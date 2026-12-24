import type { Author, StoredContent } from '../types.js'
import { unknownKeys } from './content.js'
import { stableStringify } from './json.js'
import { isObject, objectEntries } from './objects.js'
import { isOrder } from './order.js'
import { isTheme } from './theme.js'

/** Why a scheduled draft did not go live when due. */
export type BlockedReason = 'changed' | 'invalid'

/** Set by the scheduler; cleared when the draft is saved, scheduled again or published. */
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
  /** ISO UTC when scheduled; null for a plain draft. */
  publishAt: null | string
}

const isBlocked = (value: unknown): value is Blocked =>
  isObject(value) &&
  (value.reason === 'changed' || value.reason === 'invalid') &&
  (value.summary === undefined || typeof value.summary === 'string')

const copyBlocked = ({ reason, summary }: Blocked): Blocked =>
  summary === undefined ? { reason } : { reason, summary }

const isAuthor = (value: unknown): value is Author =>
  isObject(value) && typeof value.name === 'string' && typeof value.email === 'string'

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
  } = raw
  const time = typeof publishAt === 'string' ? Date.parse(publishAt) : Number.NaN
  if (
    (publishAt !== null && Number.isNaN(time)) ||
    !(author === null || isAuthor(author)) ||
    !(base === null || typeof base === 'string') ||
    !(blocked === null || isBlocked(blocked)) ||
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
      ...(isTheme(content.theme) ? { theme: content.theme } : {}),
    },
    note,
    publishAt: publishAt === null ? null : new Date(time).toISOString(),
  }
}

export const serializeDraft = (draft: DraftFile): string => stableStringify(draft)
