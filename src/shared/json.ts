import { isObject } from './objects.js'

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(sortKeys)
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .map(([key, entry]): [string, unknown] => [key, sortKeys(entry)])
        // A copy, so sorting changes nothing shared; `toSorted` needs a newer lib than ES2022.
        // oxlint-disable-next-line unicorn/no-array-sort
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    )
  }
  return value
}

/** Sorted keys at every level, two-space indent, trailing newline: one stable diff per change. */
export const stableStringify = (value: unknown): string =>
  `${JSON.stringify(sortKeys(value), null, 2)}\n`

/** The JSON in `bytes`, or undefined when it is not JSON (a bad hand edit, a merge conflict). */
export const parseJsonBytes = (bytes: Uint8Array): unknown => {
  try {
    return JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return undefined
  }
}
