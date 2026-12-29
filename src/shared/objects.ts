export type JsonObject = Record<string, unknown>

export const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** The entries of `value` that are objects; everything else is dropped. */
export const objectEntries = (value: unknown): Record<string, JsonObject> => {
  const out: Record<string, JsonObject> = {}
  for (const [key, entry] of Object.entries(asObject(value))) {
    if (isObject(entry)) {
      out[key] = entry
    }
  }
  return out
}

export const asObject = (value: unknown): JsonObject => (isObject(value) ? value : {})

/** `null`, `undefined` and `''` count as empty, as in Payload's required check. */
export const isEmptyValue = (value: unknown): boolean =>
  value === null || value === undefined || value === ''

export const kindOf = (value: unknown): string => {
  if (value === null) {
    return 'null'
  }
  if (Array.isArray(value)) {
    return 'array'
  }
  return typeof value
}

export const isFiniteNumberOrNull = (value: unknown): boolean =>
  value === null || (typeof value === 'number' && Number.isFinite(value))

/** A value stored where the code now has a group, such as the text a text field left. */
export const isInPlaceOfGroup = (value: unknown): boolean =>
  value !== undefined && value !== null && !isObject(value)
