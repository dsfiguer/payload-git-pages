export const NOTE_MAX_LENGTH = 200

/** Longest raw note to clean: cleaning takes quadratic time on nested markers. */
export const RAW_NOTE_MAX_LENGTH: number = NOTE_MAX_LENGTH * 4

const SEPARATOR = String.raw`[\s_-]*`
const TARGETS = [
  'ci',
  'actions',
  'netlify',
  'vercel',
  'deploy',
  'build',
  'cf-pages',
  'cloudflare-pages',
]
  .map((target) => target.replace('-', SEPARATOR))
  .join('|')
const CI_SKIP_TOKENS = new RegExp(
  String.raw`\[${SEPARATOR}(?:(?:skip|no)${SEPARATOR}(?:${TARGETS})|(?:${TARGETS})${SEPARATOR}skip)${SEPARATOR}\]|skip-checks\s*:\s*true`,
  'gi',
)

/**
 * An editor's change note as one line: whitespace collapsed, and the markers that stop a deploy
 * (`[skip ci]`, `[ci skip]`, `[no ci]`, `[skip actions]`, `[skip netlify]`, `[CF-Pages-Skip]`,
 * `skip-checks: true`, with space, `-` or `_` between words) removed, repeatedly so a marker
 * nested in another cannot rebuild one. The caller rejects raw notes longer than
 * RAW_NOTE_MAX_LENGTH before, and cleaned ones longer than NOTE_MAX_LENGTH after.
 */
export const cleanNote = (raw: unknown): string => {
  if (typeof raw !== 'string') {
    return ''
  }
  let note = raw
  for (let previous = ''; previous !== note;) {
    previous = note
    note = note.replace(CI_SKIP_TOKENS, ' ')
  }
  return note.replace(/\s+/g, ' ').trim()
}

/** The publish commit message: the cleaned note, or "Publish <label>". */
export const publishMessage = (note: string, pageLabel: string): string =>
  cleanNote(note) || `Publish ${pageLabel}`
