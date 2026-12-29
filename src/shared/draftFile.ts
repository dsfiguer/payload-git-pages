import type { Author, StoredContent, UserRef } from '../types.js'
import { unknownKeys } from './content.js'
import { stableStringify } from './json.js'
import { isObject, objectEntries } from './objects.js'
import { isOrder } from './order.js'

/** Why a scheduled draft did not go live when due. */
export type BlockedReason = 'changed' | 'invalid'

/**
 * Set by the scheduler; cleared when the draft is scheduled again or published, and by a save
 * unless the live page changed since the draft was started.
 */
export type Blocked = {
  reason: BlockedReason
  /** `invalid`: what was wrong, in the field engine's words. */
  summary?: string
}

/** A page's or global's change not yet live: `<contentDir or globalsDir>/_drafts/<slug>.json`. At most one each. */
export type DraftFile = {
  /** Commit author of the publish; null: the token's owner (or local git config). */
  author: Author | null
  /** Blob sha of the live page file it was built on; null when there was none. */
  base: null | string
  /** Why the scheduler left it unpublished at its time; null when it did not or was not due. */
  blocked: Blocked | null
  /** Who saved it last, for the editor's banner; '' when unknown. */
  by: string
  /** The whole page, every locale, normalized. */
  content: StoredContent
  /** The editor's change note for the publish commit; '' when none. */
  note: string
  /** ISO UTC when scheduled; null for a plain draft. A file may give another offset. */
  publishAt: null | string
  /**
   * Who set the schedule or saved it last; publish-due checks their publish access and validates
   * as them. Null for a plain draft, and in a hand-written or older file.
   */
  scheduledBy: null | UserRef
}

// An ISO 8601 date and time that ends in `Z` or an offset.
const ZONED_TIME =
  /^(?:\d{4}|[+-]\d{6})-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/

/**
 * The epoch milliseconds of a time with its zone; NaN for anything else. Without a zone,
 * `Date.parse` would read the time in the server's own.
 */
export const parseZonedTime = (value: string): number =>
  ZONED_TIME.test(value) ? Date.parse(value) : Number.NaN

const isBlocked = (value: unknown): value is Blocked =>
  isObject(value) &&
  (value.reason === 'changed' || value.reason === 'invalid') &&
  (value.summary === undefined || typeof value.summary === 'string')

const copyBlocked = ({ reason, summary }: Blocked): Blocked =>
  summary === undefined ? { reason } : { reason, summary }

const isAuthor = (value: unknown): value is Author =>
  isObject(value) && typeof value.name === 'string' && typeof value.email === 'string'

const isUserRef = (value: unknown): value is UserRef =>
  isObject(value) &&
  typeof value.collection === 'string' &&
  (typeof value.id === 'string' || typeof value.id === 'number')

/** The file's fields; null when `content` is missing or any field has the wrong type. */
export const parseDraft = (raw: unknown): DraftFile | null => {
  if (!isObject(raw)) {
    return null
  }
  const {
    author = null,
    base = null,
    blocked = null,
    by = '',
    content,
    note = '',
    publishAt = null,
    scheduledBy = null,
  } = raw
  const time = typeof publishAt === 'string' ? parseZonedTime(publishAt) : Number.NaN
  if (
    (publishAt !== null && Number.isNaN(time)) ||
    !(author === null || isAuthor(author)) ||
    !(base === null || typeof base === 'string') ||
    !(blocked === null || isBlocked(blocked)) ||
    !(scheduledBy === null || isUserRef(scheduledBy)) ||
    typeof by !== 'string' ||
    typeof note !== 'string' ||
    !isObject(content) ||
    !isObject(content.sections) ||
    !(content.seo === undefined || isObject(content.seo))
  ) {
    return null
  }
  return {
    author: author && { name: author.name, email: author.email },
    base,
    blocked: blocked && copyBlocked(blocked),
    by,
    content: {
      ...unknownKeys('page', content),
      ...(isOrder(content.order) ? { order: content.order } : {}),
      sections: objectEntries(content.sections),
      ...(content.seo === undefined ? {} : { seo: content.seo }),
    },
    note,
    publishAt: publishAt === null ? null : new Date(time).toISOString(),
    // Only these two keys: nothing else about a user belongs in the file.
    scheduledBy:
      publishAt === null || !scheduledBy
        ? null
        : { collection: scheduledBy.collection, id: scheduledBy.id },
  }
}

export const serializeDraft = (draft: DraftFile): string => stableStringify(draft)
