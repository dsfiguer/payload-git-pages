import {
  type ErrorFieldDetail,
  type ErrorParams,
  GitPagesError,
  type MessageKey,
} from '../errors.js'
import type { PageData } from '../payload/fieldEngine.js'
import { cleanNote, NOTE_MAX_LENGTH, publishMessage } from '../shared/commitMessage.js'
import { normalizePage, serializeContent } from '../shared/content.js'
import { type DraftFile, serializeDraft } from '../shared/draftFile.js'
import { parseJsonBytes } from '../shared/json.js'
import type { DraftState } from '../shared/status.js'
import { blobSha } from '../storage/blobSha.js'
import type { FileChange } from '../storage/port.js'
import { formatMessage, gitPagesEn } from '../translations.js'
import type { PageDefinition, StoredContent } from '../types.js'
import { type Actor, type PageDeps, themeOf } from './deps.js'
import { draftStateOf, encodeText, type LiveFile, readDraft, readLive } from './files.js'

export type SaveInput = {
  /** One locale's page data, as the form holds it, with the page's `theme` when it has one. */
  data: PageData
  /** The draft file's sha the editor loaded (`PageState.draftSha`); null: no draft. */
  expectedDraftSha: null | string
  /** The live file's sha the editor loaded; null: no file. */
  expectedSha: null | string
  /**
   * A version (commit sha) restored into the editor: its content is the base. Without it the base
   * is the draft when one can be read, else the live file.
   */
  from?: string
  /** The locale `data` is in; null without localization. */
  locale: null | string
}

const invalidError = (errors: ErrorFieldDetail[], summary: string): GitPagesError =>
  new GitPagesError('invalid', { summary }, { fieldErrors: errors })

const invalidDraft = (path: string, key: MessageKey, params?: ErrorParams): GitPagesError => {
  const message = formatMessage(gitPagesEn[key], params)
  return invalidError([{ i18n: { key, params }, message, path }], message)
}

/** The note as one line, without CI skip tokens; `invalid` when longer than NOTE_MAX_LENGTH. */
const checkedNote = (raw: string): string => {
  const note = cleanNote(raw)
  if (note.length > NOTE_MAX_LENGTH) {
    throw invalidDraft('note', 'noteTooLong', { max: NOTE_MAX_LENGTH })
  }
  return note
}

/** A scheduled draft goes live on its own, so changing or removing it takes publish access. */
const requirePublishForScheduled = (draft: DraftFile | null, canPublish: boolean): void => {
  if (draft?.publishAt != null && !canPublish) {
    throw new GitPagesError('forbidden')
  }
}

type Built = {
  content: StoredContent
  draft: DraftFile | null
  draftSha: null | string
  json: string
  live: LiveFile
}

/**
 * The page as the editor's action would store it: the posted locale merged onto the base (a
 * restored version, else the draft, else the live file). Checks both shas first. Validates every
 * locale when `validate` is 'always', or 'if-scheduled' and the draft being changed is scheduled.
 */
const buildPage = async (
  deps: PageDeps,
  page: PageDefinition,
  input: SaveInput,
  validate: 'always' | 'if-scheduled',
  canPublish: boolean,
): Promise<Built> => {
  const [live, stored] = await Promise.all([readLive(deps, page.slug), readDraft(deps, page.slug)])
  if (live.sha !== input.expectedSha || stored.sha !== input.expectedDraftSha) {
    throw new GitPagesError('stale')
  }
  requirePublishForScheduled(stored.file, canPublish)
  let raw: unknown = stored.file ? stored.file.content : live.raw
  if (input.from) {
    const version = await deps.storage.read(deps.layout.pageFile(page.slug), input.from)
    if (!version) {
      throw invalidDraft('data', 'versionNotInHistory')
    }
    raw = parseJsonBytes(version.bytes)
  }
  const base = normalizePage(
    page,
    deps.options.sections,
    raw,
    deps.localization,
    themeOf(deps, page),
  )
  const merged = await deps.engine.merge({
    data: input.data,
    locale: input.locale,
    page,
    request: deps.request,
    stored: base,
  })
  const firstError = merged.errors[0]
  if (firstError) {
    throw invalidError(merged.errors, firstError.message)
  }
  // A restored version starts a plain draft, so an old schedule does not apply to it.
  const scheduled = !input.from && stored.file?.publishAt != null
  if (validate === 'always' || scheduled) {
    const invalid = await deps.engine.validate({
      content: merged.stored,
      locale: input.locale,
      page,
      request: deps.request,
    })
    if (invalid) {
      throw invalidError(invalid.errors, invalid.summary)
    }
  }
  return {
    content: merged.stored,
    draft: stored.file,
    draftSha: stored.sha,
    json: serializeContent(merged.stored),
    live,
  }
}

const putFile = (path: string, bytes: Uint8Array | null): FileChange => ({ bytes, path })

/**
 * Stores the form as the page's draft; the live page is untouched. A plain draft is not
 * validated; a scheduled one is, as it goes live on its own. Content equal to the live page
 * removes the draft. `saved` is false when nothing changed. Replacing a scheduled draft needs
 * `canPublish` (the user's publish access), else `forbidden`.
 */
export const saveDraft = async (
  deps: PageDeps,
  page: PageDefinition,
  actor: Actor,
  input: SaveInput & { canPublish: boolean },
): Promise<{ draft: DraftState | null; saved: boolean }> => {
  const { content, draft, draftSha, json, live } = await buildPage(
    deps,
    page,
    input,
    'if-scheduled',
    input.canPublish,
  )
  const draftPath = deps.layout.draftFile(page.slug)
  const base = {
    author: actor.author,
    expect: { [deps.layout.pageFile(page.slug)]: live.sha, [draftPath]: draftSha },
    message: `Draft: ${page.label}`,
    quiet: true,
  }
  if (blobSha(encodeText(json)) === live.sha) {
    if (!draftSha) {
      return { draft: null, saved: false }
    }
    await deps.storage.commit({ ...base, files: [putFile(draftPath, null)] })
    return { draft: null, saved: true }
  }
  if (draft && draftSha && serializeContent(draft.content) === json) {
    return { draft: draftStateOf(draft, draftSha, live.sha), saved: false }
  }
  // A restored version starts a fresh plain draft: an old schedule and note do not carry over.
  const kept = input.from ? null : draft
  const file: DraftFile = {
    author: actor.author ?? null,
    base: kept ? kept.base : live.sha,
    blocked: null,
    by: actor.name,
    content,
    note: kept?.note ?? '',
    publishAt: kept?.publishAt ?? null,
  }
  const bytes = encodeText(serializeDraft(file))
  await deps.storage.commit({ ...base, files: [putFile(draftPath, bytes)] })
  return { draft: draftStateOf(file, blobSha(bytes), live.sha), saved: true }
}

/**
 * Validates the page in every locale and writes its live file, removing its draft, in one
 * commit. The message is the cleaned note, else "Publish <label>". Publishing what is already
 * live, with no draft, writes nothing (`saved` false).
 */
export const publishPage = async (
  deps: PageDeps,
  page: PageDefinition,
  actor: Actor,
  input: SaveInput & { note: string },
): Promise<{ saved: boolean; sha: null | string }> => {
  const note = checkedNote(input.note)
  const { draftSha, json, live } = await buildPage(deps, page, input, 'always', true)
  const bytes = encodeText(json)
  const sha = blobSha(bytes)
  if (sha === live.sha && !draftSha) {
    return { saved: false, sha }
  }
  const pageFile = deps.layout.pageFile(page.slug)
  const draftFile = deps.layout.draftFile(page.slug)
  // The page before its draft, so a failure in between never loses the draft's content.
  const files = [
    ...(sha === live.sha ? [] : [putFile(pageFile, bytes)]),
    ...(draftSha ? [putFile(draftFile, null)] : []),
  ]
  await deps.storage.commit({
    author: actor.author,
    expect: { [pageFile]: live.sha, [draftFile]: draftSha },
    files,
    message: publishMessage(note, page.label),
    quiet: sha === live.sha,
  })
  return { saved: true, sha }
}

/**
 * Stores the page, validated, as its draft to go live at `publishAt` with `note`. Its base
 * becomes the live page as it is now, so a confirmed outside change no longer blocks it.
 */
export const schedulePage = async (
  deps: PageDeps,
  page: PageDefinition,
  actor: Actor,
  input: SaveInput & { note: string; publishAt: string },
): Promise<{ draft: DraftState }> => {
  if (!deps.options.schedule) {
    throw new GitPagesError('scheduling-off')
  }
  const time = Date.parse(input.publishAt)
  if (Number.isNaN(time) || time <= deps.clock().getTime()) {
    throw new GitPagesError('past-time')
  }
  const note = checkedNote(input.note)
  const { content, draftSha, json, live } = await buildPage(deps, page, input, 'always', true)
  if (blobSha(encodeText(json)) === live.sha) {
    throw invalidDraft('data', 'nothingToSchedule')
  }
  const publishAt = new Date(time).toISOString()
  const file: DraftFile = {
    author: actor.author ?? null,
    base: live.sha,
    blocked: null,
    by: actor.name,
    content,
    note,
    publishAt,
  }
  const bytes = encodeText(serializeDraft(file))
  const draftPath = deps.layout.draftFile(page.slug)
  await deps.storage.commit({
    author: actor.author,
    expect: { [deps.layout.pageFile(page.slug)]: live.sha, [draftPath]: draftSha },
    files: [putFile(draftPath, bytes)],
    message: `Schedule ${page.label} for ${publishAt}`,
    quiet: true,
  })
  return { draft: draftStateOf(file, blobSha(bytes), live.sha) }
}

type DraftAction = { expectedDraftSha: null | string }

/** The page's live file and draft, checked against the draft sha the editor loaded. */
const readDraftForAction = async (deps: PageDeps, page: PageDefinition, input: DraftAction) => {
  const [live, stored] = await Promise.all([readLive(deps, page.slug), readDraft(deps, page.slug)])
  if (stored.sha !== input.expectedDraftSha) {
    throw new GitPagesError('stale')
  }
  return { live, stored }
}

/** Keeps the draft but takes its publish time away. */
export const unschedulePage = async (
  deps: PageDeps,
  page: PageDefinition,
  actor: Actor,
  input: DraftAction,
): Promise<{ draft: DraftState }> => {
  if (!deps.options.schedule) {
    throw new GitPagesError('scheduling-off')
  }
  const { live, stored } = await readDraftForAction(deps, page, input)
  if (!stored.sha) {
    throw new GitPagesError('stale')
  }
  if (!stored.file) {
    throw invalidDraft('data', 'draftUnreadableAction')
  }
  if (stored.file.publishAt === null) {
    return { draft: draftStateOf(stored.file, stored.sha, live.sha) }
  }
  const file: DraftFile = { ...stored.file, blocked: null, publishAt: null }
  const bytes = encodeText(serializeDraft(file))
  const draftPath = deps.layout.draftFile(page.slug)
  await deps.storage.commit({
    author: actor.author,
    expect: { [deps.layout.pageFile(page.slug)]: live.sha, [draftPath]: stored.sha },
    files: [putFile(draftPath, bytes)],
    message: `Unschedule ${page.label}`,
    quiet: true,
  })
  return { draft: draftStateOf(file, blobSha(bytes), live.sha) }
}

/**
 * Removes the page's draft. Discarding when the editor loaded none and there is none is a no-op.
 * Discarding a scheduled draft needs `canPublish`, else `forbidden`.
 */
export const discardDraft = async (
  deps: PageDeps,
  page: PageDefinition,
  actor: Actor,
  input: DraftAction & { canPublish: boolean },
): Promise<void> => {
  const { live, stored } = await readDraftForAction(deps, page, input)
  if (!stored.sha) {
    return
  }
  requirePublishForScheduled(stored.file, input.canPublish)
  const draftPath = deps.layout.draftFile(page.slug)
  await deps.storage.commit({
    author: actor.author,
    expect: { [deps.layout.pageFile(page.slug)]: live.sha, [draftPath]: stored.sha },
    files: [putFile(draftPath, null)],
    message: `Discard draft of ${page.label}`,
    quiet: true,
  })
}
