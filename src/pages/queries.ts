import { normalizePage, parseContentBytes, unknownKeys } from '../shared/content.js'
import { slugOfFile } from '../shared/layout.js'
import { type DraftState, type PageStatus, pageStatus } from '../shared/status.js'
import { unknownPaths } from '../shared/unknownData.js'
import type { HistoryProblem, StoragePort } from '../storage/port.js'
import type {
  DocumentKind,
  Localization,
  SectionDefinition,
  SiteDocument,
  StoredContent,
  Theme,
} from '../types.js'
import type { PageDeps } from './deps.js'
import { themeOf } from './deps.js'
import { draftStateOf, readDraft, readLive } from './files.js'
import { mapLimit, READ_PARALLELISM } from './mapLimit.js'

/** How many commits of a page's file the editor can reach. */
export const VERSION_LIMIT = 50

export type PageState = {
  /**
   * The page as the editor opens it, every locale: the draft when there is one, else the live
   * file. `theme` is as stored; absent until an editor chose one.
   */
  content: StoredContent
  /** When the file was first committed; null when it has more than VERSION_LIMIT commits. */
  createdAt: null | string
  /** The page's unpublished change; null when there is none or it cannot be read. */
  draft: DraftState | null
  /** The draft file's blob sha, even when unreadable; null when there is none. Sent back. */
  draftSha: null | string
  /** The draft file exists but cannot be read; saving over it or discarding it fixes that. */
  draftUnreadable: boolean
  /**
   * Content paths of stored data the page definition no longer shows: a section id not in the
   * page, a key that no field of its section shows at any level, or a key beside the sections.
   * Kept in the file.
   */
  orphaned: string[]
  /** The live page, every locale, to compare with; null without a readable live file. */
  published: null | StoredContent
  /** The live file's blob sha; null when there is none. Sent back. */
  sha: null | string
  status: PageStatus
  /** The page has a light/dark setting. */
  themeEnabled: boolean
  /** The theme of a page that stored none; 'light' when the page has no setting. */
  themeDefault: Theme
  /** Local storage: the live file has saved changes that are not committed. */
  uncommitted: boolean
  /** The live file exists but does not hold a page; `content` then starts empty unless a draft is shown. */
  unreadable: boolean
  /** The last change to the file: the local edit not yet committed, else its newest commit. */
  updatedAt: null | string
  versionCount: number
}

export type PageListItem = {
  label: string
  publishAt: null | string
  slug: string
  status: PageStatus
}

export type VersionItem = { author: string; date: string; id: string; message: string }

export type VersionListing = {
  /** The page's saved content; null when it has no file. */
  current: null | StoredContent
  /** Why `versions` is empty; null when it is not. */
  emptyReason: 'not-committed' | 'not-published' | HistoryProblem | null
  /** The page's file, relative to the site root. */
  file: string
  /** Local storage: the file has saved changes that are not committed, so no version holds them. */
  uncommitted: boolean
  /** The commits that changed the page's file, newest first. */
  versions: VersionItem[]
}

export const orphanedPaths = (
  page: SiteDocument,
  sections: readonly SectionDefinition[],
  content: StoredContent,
  localization: Localization,
): string[] => [
  ...Object.keys(unknownKeys(page.kind, content)),
  ...Object.entries(content.sections).flatMap(([id, data]) => {
    const type = page.sections.find((section) => section.id === id)?.type
    const definition = sections.find((section) => section.slug === type)
    if (!definition) {
      return [`sections.${id}`]
    }
    return unknownPaths(definition.fields, data, `sections.${id}`, localization)
  }),
]

/** One page with its draft, shas, status and dates: one read of each file and one log call. */
export const loadPage = async (deps: PageDeps, page: SiteDocument): Promise<PageState> => {
  const { layout, options, storage } = deps
  const theme = themeOf(deps, page)
  const [live, stored, log, uncommitted] = await Promise.all([
    readLive(deps, page),
    readDraft(deps, page),
    storage.log(layout.liveFile(page), VERSION_LIMIT),
    storage.uncommitted(layout.liveFile(page)),
  ])
  const content = normalizePage(
    page,
    options.sections,
    stored.file ? stored.file.content : live.raw,
    deps.localization,
  )
  const draft =
    stored.file && stored.sha ? draftStateOf(stored.file, stored.sha, live.contentSha) : null
  const draftUnreadable = stored.sha !== null && stored.file === null
  return {
    content,
    // A full log ends at VERSION_LIMIT, not at the first commit.
    createdAt: log.length < VERSION_LIMIT ? (log.at(-1)?.date ?? uncommitted?.date ?? null) : null,
    draft,
    draftSha: stored.sha,
    draftUnreadable,
    orphaned: orphanedPaths(page, options.sections, content, deps.localization),
    published:
      live.sha === null || live.unreadable
        ? null
        : normalizePage(page, options.sections, live.raw, deps.localization),
    sha: live.sha,
    status: pageStatus({
      draft,
      draftUnreadable,
      liveUnreadable: live.unreadable,
      uncommitted: uncommitted?.certain ?? false,
    }),
    themeDefault: theme?.defaultValue ?? 'light',
    themeEnabled: theme !== null,
    uncommitted: uncommitted?.certain ?? false,
    unreadable: live.unreadable,
    updatedAt: uncommitted?.date ?? log[0]?.date ?? null,
    versionCount: log.length,
  }
}

/**
 * The status of each of `pages`, all of one `kind`. The live and drafts folders are listed once;
 * only pages that have a file are read.
 */
export const listDocuments = async (
  deps: PageDeps,
  kind: DocumentKind,
  pages: readonly Pick<SiteDocument, 'label' | 'slug'>[],
): Promise<PageListItem[]> => {
  const { layout, storage } = deps
  const [liveFiles, draftFiles] = await Promise.all([
    storage.list(layout.liveDir(kind)),
    storage.list(layout.draftsDir(kind)),
  ])
  const hasLive = new Set(liveFiles.map(slugOfFile))
  const hasDraft = new Set(draftFiles.map(slugOfFile))
  return mapLimit(pages, READ_PARALLELISM, async ({ label, slug }): Promise<PageListItem> => {
    const [live, stored, uncommitted] = await Promise.all([
      hasLive.has(slug) ? readLive(deps, { kind, slug }) : null,
      hasDraft.has(slug) ? readDraft(deps, { kind, slug }) : null,
      hasLive.has(slug) ? storage.uncommitted(layout.liveFile({ kind, slug })) : null,
    ])
    const draft =
      stored?.file && stored.sha
        ? draftStateOf(stored.file, stored.sha, live?.contentSha ?? null)
        : null
    return {
      label,
      publishAt: draft?.publishAt ?? null,
      slug,
      status: pageStatus({
        draft,
        draftUnreadable: stored !== null && stored.file === null,
        liveUnreadable: live?.unreadable ?? false,
        uncommitted: uncommitted?.certain ?? false,
      }),
    }
  })
}

const emptyReasonOf = async (
  storage: StoragePort,
): Promise<NonNullable<VersionListing['emptyReason']>> =>
  (await storage.historyProblem()) ?? (storage.kind === 'local' ? 'not-committed' : 'not-published')

export const listVersions = async (deps: PageDeps, page: SiteDocument): Promise<VersionListing> => {
  const { layout, options, storage } = deps
  const file = layout.liveFile(page)
  const [live, log, uncommitted] = await Promise.all([
    readLive(deps, page),
    storage.log(file, VERSION_LIMIT),
    storage.uncommitted(file),
  ])
  return {
    current:
      live.sha === null ? null : normalizePage(page, options.sections, live.raw, deps.localization),
    emptyReason: log.length === 0 ? await emptyReasonOf(storage) : null,
    file,
    uncommitted: uncommitted?.certain ?? false,
    versions: log.map((commit) => ({
      author: commit.authorName,
      date: commit.date,
      id: commit.sha,
      message: commit.message.split('\n')[0] ?? '',
    })),
  }
}

/**
 * A version's content (`sha`: a commit from `listVersions`); null when it has no file for the page,
 * and `content` null when its file cannot be read, so it never passes for an empty page.
 */
export const getVersion = async (
  deps: PageDeps,
  page: SiteDocument,
  sha: string,
): Promise<{ content: null | StoredContent } | null> => {
  const stored = await deps.storage.read(deps.layout.liveFile(page), sha)
  if (!stored) {
    return null
  }
  const raw = parseContentBytes(stored.bytes)
  return {
    // Versions saved before a field's `localized` changed are converted.
    content: raw ? normalizePage(page, deps.options.sections, raw, deps.localization) : null,
  }
}
