import { type DataField, dataFields, isImageField } from '../fields.js'
import { isObject, type JsonObject } from '../objects.js'

const childNamesOf = (group: DataField): string[] =>
  dataFields(group.fields ?? []).map(({ name }) => name)

export const LOOKS_LIKE_LOCALE: RegExp = /^[a-z]{2,3}(?:[-_][a-z0-9]+)*$/i

/**
 * Whether an object with keys that are not locales of the config is still keyed by locale, some
 * of them removed from the config since. Told apart from the field's own value by its type.
 */
const hasRemovedLocales = (
  value: JsonObject,
  codes: readonly string[],
  field: DataField,
): boolean => {
  const keys = Object.keys(value)
  const entries = Object.values(value).filter((entry) => entry !== null)
  const hasConfigured = keys.some((key) => codes.includes(key))
  const allLookLikeLocales = keys.every((key) => codes.includes(key) || LOOKS_LIKE_LOCALE.test(key))
  if (field.type === 'json' && !isImageField(field)) {
    // Any keys are possible in json, so its own value can still be mistaken: `{ en: 1, max: 2 }`.
    return hasConfigured && allLookLikeLocales
  }
  if (field.type === 'richText') {
    return !('root' in value) && (hasConfigured || allLookLikeLocales)
  }
  if (field.type === 'relationship' || field.type === 'upload') {
    // A field that points at several collections stores `{ relationTo, value }`.
    const isReference = 'relationTo' in value && 'value' in value
    return !isReference && (hasConfigured || allLookLikeLocales)
  }
  if (field.type === 'group' || field.type === 'json') {
    const childNames = childNamesOf(field)
    return (
      entries.every(isObject) &&
      !keys.some((key) => childNames.includes(key)) &&
      (hasConfigured || allLookLikeLocales)
    )
  }
  if (field.type === 'array' || field.type === 'blocks') {
    return entries.every(Array.isArray)
  }
  return !entries.some(isObject)
}

/**
 * A stored locale-keyed value of `field`. Locales removed from the config are accepted, so what
 * is stored for the others stays readable. A group may have fields named like locales: it is one
 * only when each entry can be a group and, once it is not localized, when a key is a locale of the
 * config and not all of them are its fields.
 */
export const isLocaleObject = (
  value: unknown,
  codes: readonly string[],
  field: DataField,
): value is JsonObject => {
  if (!isObject(value)) {
    return false
  }
  const keys = Object.keys(value)
  if (keys.length === 0) {
    return false
  }
  if (field.type === 'group') {
    const childNames = childNamesOf(field)
    const canBeGroups = Object.values(value).every((entry) => entry === null || isObject(entry))
    if (!canBeGroups) {
      return false
    }
    if (!field.localized) {
      // Other keys may as well be fields that were renamed or removed.
      return (
        keys.some((key) => codes.includes(key)) &&
        !keys.every((key) => childNames.includes(key)) &&
        (keys.every((key) => codes.includes(key)) || hasRemovedLocales(value, codes, field))
      )
    }
  }
  return keys.every((key) => codes.includes(key)) || hasRemovedLocales(value, codes, field)
}

/**
 * Whether a localized field's value is no value: null, undefined, or `''` on a text or textarea
 * field. A group is an object even when nothing in it is set.
 */
export const isUnset = (field: DataField | undefined, value: unknown): boolean => {
  if (value === null || value === undefined) {
    return true
  }
  if (value === '') {
    return field?.type === 'text' || field?.type === 'textarea'
  }
  if (field?.type !== 'group' || !isObject(value)) {
    return false
  }
  const children = dataFields(field.fields ?? [])
  return Object.entries(value).every(([key, entry]) =>
    isUnset(
      children.find(({ name }) => name === key),
      entry,
    ),
  )
}

/**
 * One locale of a localized field's stored value, by Payload's afterRead rule (promise.js:57-88):
 * the value is replaced only when it is null or undefined, or `''` on a text or textarea field,
 * and only by the first of the other locales in `chain` that is not null, undefined or `''`.
 * Unlike in Payload, `false` and `0` are inherited too, and a group with nothing set counts as null.
 */
export const readLocale = (
  field: DataField,
  byLocale: JsonObject,
  chain: readonly string[],
): unknown => {
  const [locale = '', ...fallbacks] = chain
  const own = byLocale[locale]
  if (!isUnset(field, own)) {
    return own
  }
  const inherited = fallbacks
    .map((code) => byLocale[code])
    .find((entry) => !isUnset(field, entry) && entry !== '')
  if (inherited !== undefined) {
    return inherited
  }
  // A group emptied in another locale is empty here too, not back at its defaults.
  const emptied = field.type === 'group' && fallbacks.map((code) => byLocale[code]).find(isObject)
  return own === undefined && emptied ? emptied : own
}
