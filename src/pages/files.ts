import { type DraftFile, parseDraft } from '../shared/draftFile.js'
import { parseJsonBytes } from '../shared/json.js'
import type { DraftState } from '../shared/status.js'
import type { SiteDocument } from '../types.js'
import type { PageDeps } from './deps.js'

export const encodeText = (text: string): Uint8Array => new TextEncoder().encode(text)

/** A page's or global's live file. */
export type LiveFile = {
  /** The parsed JSON; undefined when there is no file or it is not JSON. */
  raw: unknown
  /** The file's blob sha; null when there is no file. */
  sha: null | string
  /** The file exists but is not JSON (a bad hand edit, a merge conflict). */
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
    return { raw: undefined, sha: null, unreadable: false }
  }
  const raw = parseJsonBytes(stored.bytes)
  return { raw, sha: stored.sha, unreadable: raw === undefined }
}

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

export const draftStateOf = (file: DraftFile, sha: string, liveSha: null | string): DraftState => ({
  blocked: file.blocked,
  by: file.by,
  note: file.note,
  publishAt: file.publishAt,
  sha,
  stale: file.base !== liveSha,
})
