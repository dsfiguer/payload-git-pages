import { cleanNote, publishMessage } from '../shared/commitMessage.js'
import { normalizePage, serializeContent } from '../shared/content.js'
import { type Blocked, type DraftFile, serializeDraft } from '../shared/draftFile.js'
import { GitPagesError } from '../errors.js'
import { slugOfFile } from '../shared/layout.js'
import type { FileChange } from '../storage/port.js'
import type { DocumentKind, SiteDocument, StoredContent } from '../types.js'
import { documentsOf, type PageDeps } from './deps.js'
import { encodeText, type LiveFile, liveHolds, readDraft, readLive } from './files.js'
import { mapLimit, READ_PARALLELISM } from './mapLimit.js'

export type PublishDueResult = {
  /** Due, but the live page changed after the change was scheduled, or an earlier run blocked it: Needs review. */
  blocked: string[]
  /**
   * Due, but no longer valid, or its scheduler can no longer be found or publish it: now Needs
   * review.
   */
  invalid: string[]
  published: string[]
  /**
   * No such page any more, an unreadable draft file, or a check or a write that failed (logged):
   * left in place.
   */
  skipped: string[]
}

type Candidate = {
  /** The draft's content normalized against the current config: what is validated and written. */
  content: StoredContent
  file: DraftFile
  live: LiveFile
  page: SiteDocument
  /** The draft file's blob sha. */
  sha: string
  slug: string
}

type Marked = { blocked: Blocked; candidate: Candidate }

/** What one commit holds. */
type Batch = { marked: Marked[]; published: Candidate[] }

type Loaded =
  | { candidate: Candidate; slug: string; state: 'due' }
  | { slug: string; state: 'not-due' | 'skipped' }

/** Stored in the draft file and shown in the editor's banner, in English as the engine's words are. */
const SCHEDULER_GONE = 'the user who scheduled it can no longer be found'
const SCHEDULER_REFUSED = 'the user who scheduled it can no longer publish it'

const isDue = (file: DraftFile, now: Date): boolean =>
  file.publishAt !== null && Date.parse(file.publishAt) <= now.getTime()

/**
 * Why the draft cannot go live, or null. The user who scheduled it must still be able to publish
 * it, and it is validated as them; one without a stored scheduler, as no user.
 */
const problemOf = async (
  deps: PageDeps,
  { content, file, page }: Candidate,
): Promise<null | string> => {
  const user = file.scheduledBy ? await deps.loadUser(file.scheduledBy) : null
  if (file.scheduledBy && !user) {
    return SCHEDULER_GONE
  }
  if (user && !(await deps.mayPublish(page, user))) {
    return SCHEDULER_REFUSED
  }
  const invalid = await deps.engine.validate({
    content,
    locale: null,
    page,
    request: user ? { user } : undefined,
  })
  return invalid?.summary ?? null
}

const liveHoldsDraft = ({ content, live }: Candidate): boolean =>
  liveHolds(live, serializeContent(content))

/** Writes the published pages' live files and removes their drafts, and stores the marks. */
const commitBatch = (
  { layout, storage }: PageDeps,
  { marked, published }: Batch,
): Promise<null | string> => {
  const files: FileChange[] = []
  const expect: Record<string, null | string> = {}
  for (const { live, page, sha } of [...published, ...marked.map(({ candidate }) => candidate)]) {
    expect[layout.liveFile(page)] = live.sha
    expect[layout.draftFile(page)] = sha
  }
  // Every page before any draft is removed, so a failure in between never loses a draft's content.
  for (const candidate of published) {
    // A local file that already holds the draft is left as it is.
    if (storage.kind === 'github' || !liveHoldsDraft(candidate)) {
      const bytes = encodeText(serializeContent(candidate.content))
      files.push({ bytes, path: layout.liveFile(candidate.page) })
    }
  }
  for (const { page } of published) {
    files.push({ bytes: null, path: layout.draftFile(page) })
  }
  for (const { blocked, candidate } of marked) {
    const file: DraftFile = { ...candidate.file, blocked }
    files.push({
      bytes: encodeText(serializeDraft(file)),
      path: layout.draftFile(candidate.page),
    })
  }
  return storage.commit({
    author: published.length === 1 ? (published[0]?.file.author ?? undefined) : undefined,
    expect,
    files,
    message: commitMessage(published, marked),
    quiet: published.length === 0,
  })
}

/**
 * Whether a failed local commit still put a new page live, leaving only its draft behind. GitHub
 * commits are all or nothing.
 */
const wentLive = async (deps: PageDeps, { published }: Batch): Promise<boolean> => {
  const [candidate] = published
  if (deps.storage.kind !== 'local' || !candidate || liveHoldsDraft(candidate)) {
    return false
  }
  const live = await readLive(deps, candidate.page)
  return liveHoldsDraft({ ...candidate, live })
}

/**
 * Moves every scheduled draft of a page or global due at `now` onto its live file: on GitHub in
 * one commit (one rebuild), on local files one document at a time, so one that cannot be written
 * does not hold back the others. The run fails only when nothing could be written.
 * Each is first checked against the current config, as the user who scheduled it. One that is
 * invalid, whose scheduler is gone or may no longer publish it, or whose live page changed since
 * it was scheduled, stays a draft and becomes Needs review: its `blocked` field says why, and it
 * is left alone by later runs until an editor schedules or publishes it, or saves it while the
 * live page is still the one it was started from. Plain drafts are left alone.
 * A save between the reads and the commit makes the commit fail with `stale` and writes nothing
 * of it; the next run tries again.
 */
export const publishDue = async (deps: PageDeps, now: Date): Promise<PublishDueResult> => {
  const { layout, options, storage } = deps
  const result: PublishDueResult = { blocked: [], invalid: [], published: [], skipped: [] }
  const draftSlugs = async (kind: DocumentKind): Promise<string[]> =>
    (await storage.list(layout.draftsDir(kind)))
      .map(slugOfFile)
      .filter((slug) => slug !== null)
      // A copy made by `map`, so sorting changes nothing shared; `toSorted` needs a newer lib than ES2022.
      // oxlint-disable-next-line unicorn/no-array-sort
      .sort()
  const documents = documentsOf(options)
  const loaded: Loaded[] = []
  for (const kind of ['page', 'global'] as const) {
    loaded.push(
      ...(await mapLimit(
        await draftSlugs(kind),
        READ_PARALLELISM,
        async (slug): Promise<Loaded> => {
          const page = documents.find(
            (candidate) => candidate.kind === kind && candidate.slug === slug,
          )
          const stored = await readDraft(deps, { kind, slug })
          if (!page || !stored.file || !stored.sha) {
            return { slug, state: 'skipped' }
          }
          if (!isDue(stored.file, now)) {
            return { slug, state: 'not-due' }
          }
          const live = await readLive(deps, page)
          return {
            slug,
            state: 'due',
            candidate: {
              content: normalizePage(
                page,
                options.sections,
                stored.file.content,
                deps.localization,
              ),
              file: stored.file,
              live,
              page,
              sha: stored.sha,
              slug,
            },
          }
        },
      )),
    )
  }

  const toPublish: Candidate[] = []
  const toMark: Marked[] = []
  for (const entry of loaded) {
    if (entry.state === 'skipped') {
      result.skipped.push(entry.slug)
    } else if (entry.state === 'due') {
      const { candidate } = entry
      if (candidate.file.blocked) {
        result.blocked.push(entry.slug)
      } else if (
        candidate.file.base !== candidate.live.contentSha &&
        // A local run can write the page and not remove its draft; that is no outside change.
        !(storage.kind === 'local' && liveHoldsDraft(candidate))
      ) {
        toMark.push({ blocked: { reason: 'changed' }, candidate })
      } else {
        let problem: null | string
        try {
          // oxlint-disable-next-line no-await-in-loop -- a validator may call a service; one at a time
          problem = await problemOf(deps, candidate)
        } catch (error) {
          // Loading the user, an access function, or a field's own validate or hook threw. The
          // other pages still go live; the next run tries again.
          deps.logCheckFailure(candidate.page, error)
          result.skipped.push(entry.slug)
          continue
        }
        if (problem === null) {
          toPublish.push(candidate)
        } else {
          toMark.push({ blocked: { reason: 'invalid', summary: problem }, candidate })
        }
      }
    }
  }
  if (toPublish.length === 0 && toMark.length === 0) {
    return result
  }

  const batches: Batch[] =
    storage.kind === 'github'
      ? [{ marked: toMark, published: toPublish }]
      : [
          ...toPublish.map((candidate): Batch => ({ marked: [], published: [candidate] })),
          ...toMark.map((mark): Batch => ({ marked: [mark], published: [] })),
        ]
  const done: (Batch & { sha: null | string })[] = []
  const failed: (Batch & { error: unknown })[] = []
  for (const batch of batches) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- one write at a time
      done.push({ ...batch, sha: await commitBatch(deps, batch) })
    } catch (error) {
      // A stale write wrote nothing: a page that is live already is another run's to report.
      const stale = error instanceof GitPagesError && error.code === 'stale'
      // oxlint-disable-next-line no-await-in-loop -- reads what that write left
      if (!stale && (await wentLive(deps, batch))) {
        done.push({ ...batch, sha: null })
        for (const { page } of batch.published) {
          deps.logDraftLeft(page, error)
        }
      } else {
        failed.push({ ...batch, error })
      }
    }
  }
  for (const { error, marked, published } of failed) {
    for (const { page, slug } of [...published, ...marked.map(({ candidate }) => candidate)]) {
      deps.logWriteFailure(page, error)
      result.skipped.push(slug)
    }
  }
  const [firstFailure] = failed
  if (firstFailure && done.length === 0) {
    throw firstFailure.error
  }
  result.published.push(...done.flatMap(({ published }) => published.map(({ slug }) => slug)))
  for (const { published, sha } of done) {
    for (const { page } of published) {
      // oxlint-disable-next-line no-await-in-loop -- the host's hook, one page at a time
      await deps.afterPublish({ kind: page.kind, sha, slug: page.slug })
    }
  }
  for (const { blocked, candidate } of done.flatMap(({ marked }) => marked)) {
    const list = blocked.reason === 'invalid' ? result.invalid : result.blocked
    list.push(candidate.slug)
  }
  return result
}

/** "page(s)" or "global(s)" when all are of one kind, else "item(s)". */
const nounOf = (candidates: readonly Candidate[]): string => {
  const kinds = new Set(candidates.map(({ page }) => page.kind))
  const noun = kinds.size > 1 ? 'item' : kinds.has('global') ? 'global' : 'page'
  return candidates.length === 1 ? noun : `${noun}s`
}

const commitMessage = (published: Candidate[], marked: Marked[]): string => {
  const [only] = published
  if (only && published.length === 1 && marked.length === 0) {
    return publishMessage(only.file.note, only.page.label)
  }
  const lines = [
    ...published.map(({ file, page }) => {
      const note = cleanNote(file.note)
      return note ? `${page.label}: ${note}` : page.label
    }),
    ...marked.map(({ candidate }) => `${candidate.page.label}: needs review`),
  ]
  const title =
    published.length === 0
      ? `Mark ${marked.length} scheduled ${nounOf(marked.map(({ candidate }) => candidate))} as needing review`
      : `Publish ${published.length} scheduled ${nounOf(published)}`
  return `${title}\n\n${lines.join('\n')}`
}
