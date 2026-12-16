/** Draft state and page status, shared by the server and the admin's client components. */

import type { Blocked } from './draftFile.js'

export type DraftState = {
  /** Why the scheduler did not publish it at its time; null when it did not try. */
  blocked: Blocked | null
  /** Who saved the draft last. */
  by: string
  note: string
  /** ISO UTC when scheduled; null for a plain draft. */
  publishAt: null | string
  /** The draft file's blob sha, sent back with every action. */
  sha: string
  /** The live page changed after the draft was started (by hand or a push). */
  stale: boolean
}

export type PageStatus =
  | 'draft'
  | 'needs-review'
  | 'not-committed'
  | 'published'
  | 'scheduled'
  | 'unreadable'

/**
 * A draft's own status; `published` when there is none. A scheduled draft needs review when the
 * scheduler left it unpublished, or the live page changed after it was scheduled.
 */
export const draftStatus = (draft: DraftState | null): PageStatus => {
  if (!draft) {
    return 'published'
  }
  if (draft.publishAt === null) {
    return 'draft'
  }
  return draft.stale || draft.blocked ? 'needs-review' : 'scheduled'
}

/**
 * The status shown for a page. An unreadable live file wins, then the draft's status, then
 * "not committed" (local storage only: the live file differs from git's HEAD). An unreadable
 * draft counts as a draft.
 */
export const pageStatus = (input: {
  draft: DraftState | null
  draftUnreadable?: boolean
  liveUnreadable: boolean
  uncommitted: boolean
}): PageStatus => {
  if (input.liveUnreadable) {
    return 'unreadable'
  }
  const fromDraft = draftStatus(input.draft)
  if (fromDraft !== 'published') {
    return fromDraft
  }
  if (input.draftUnreadable) {
    return 'draft'
  }
  return input.uncommitted ? 'not-committed' : 'published'
}
