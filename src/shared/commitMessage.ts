export const NOTE_MAX_LENGTH = 200

const CI_SKIP_TOKENS = /\[\s*(?:skip\s+ci|ci\s+skip)\s*\]/gi

/**
 * An editor's change note as one line: whitespace collapsed, and `[skip ci]` / `[ci skip]`
 * removed so a note cannot stop the deploy. The caller rejects notes longer than NOTE_MAX_LENGTH.
 */
export const cleanNote = (raw: unknown): string =>
  typeof raw === 'string' ? raw.replace(CI_SKIP_TOKENS, ' ').replace(/\s+/g, ' ').trim() : ''

/** The publish commit message: the note, or "Publish <label>". */
export const publishMessage = (note: string, pageLabel: string): string =>
  note || `Publish ${pageLabel}`
