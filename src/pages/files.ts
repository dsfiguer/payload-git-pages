import { parseContentBytes } from '../shared/content.js'
import { type DraftFile, parseDraft } from '../shared/draftFile.js'
import { parseJsonBytes, stableStringify } from '../shared/json.js'
import type { DraftState } from '../shared/status.js'
import { blobSha } from '../storage/blobSha.js'
import type { SiteDocument } from '../types.js'
import type { PageDeps } from './deps.js'

export const encodeText = (text: string): Uint8Array => new TextEncoder().encode(text)

/** A page's or global's live file. */
export type LiveFile = {
  /**
   * The blob sha of the content in the plugin's own format, so a formatter's rewrite keeps it: the
   * file's sha for a file the plugin wrote or one that cannot be read; null when there is no file. A
   * draft's `base`.
   */
  contentSha: null | string
  /** The parsed JSON; undefined when there is no file or it cannot be read. */
  raw: unknown
  /** The file's blob sha; null when there is no file. */
  sha: null | string
  /** The file exists but does not hold a page (a bad hand edit, a merge conflict). */
  unreadable: boolean
}

/** A page's or global's draft file. */
export type StoredDraft = {
  /** Null when there is no draft, or it cannot be read (then `sha` is set). */
  file: DraftFile | null
  /** The file's blob sha, even when unreadable; null when there is none. */
  sha: null | string
}

export const readLive = async (
  deps: PageDeps,
  page: Pick<SiteDocument, 'kind' | 'slug'>,
): Promise<LiveFile> => {
  const stored = await deps.storage.read(deps.layout.liveFile(page))
  if (!stored) {
    return { contentSha: null, raw: undefined, sha: null, unreadable: false }
  }
  const raw = parseContentBytes(stored.bytes)
  if (raw === undefined) {
    return { contentSha: stored.sha, raw, sha: stored.sha, unreadable: true }
  }
  const contentSha = blobSha(new TextEncoder().encode(stableStringify(raw)))
  return { contentSha, raw, sha: stored.sha, unreadable: false }
}

/**
 * The live file holds the content `json` stores, however it is formatted: a formatter such as
 * Prettier may have rewritten the file without changing it.
 */
export const liveHolds = (live: LiveFile, json: string): boolean =>
  live.raw !== undefined && stableStringify(live.raw) === json

export const readDraft = async (
  deps: PageDeps,
  page: Pick<SiteDocument, 'kind' | 'slug'>,
): Promise<StoredDraft> => {
  const stored = await deps.storage.read(deps.layout.draftFile(page))
  if (!stored) {
    return { file: null, sha: null }
  }
  return { file: parseDraft(parseJsonBytes(stored.bytes)), sha: stored.sha }
}

/** `liveContentSha` is the live file's `contentSha`, which the draft's `base` is compared to. */
export const draftStateOf = (
  file: DraftFile,
  sha: string,
  liveContentSha: null | string,
): DraftState => ({
  blocked: file.blocked,
  by: file.by,
  note: file.note,
  publishAt: file.publishAt,
  sha,
  stale: file.base !== liveContentSha,
})
