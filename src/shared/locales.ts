import type { Localization } from '../types.js'
import {
  type DataField,
  dataFields,
  emptyValue,
  type FieldShape,
  isImageField,
  rowFields,
} from './fields.js'
import { asObject, isObject, type JsonObject } from './objects.js'

export type LocaleOptions = { locale: string; localization: Localization }

type LocaleEntry = { code: string; fallbackLocale?: string | string[] }

const entriesOf = (localization: Localization): LocaleEntry[] =>
  localization
    ? localization.locales.map((entry) => (typeof entry === 'string' ? { code: entry } : entry))
    : []

export const localeCodes = (localization: Localization): string[] =>
  entriesOf(localization).map(({ code }) => code)

/**
 * The locales read for `locale`, in order: itself, then its own `fallbackLocale` (one or a list),
 * else `defaultLocale`, Payload's documented rule. Just `[locale]` when fallback is off.
 */
export const fallbackChain = (localization: Localization, locale: string): string[] => {
  if (!localization || localization.fallback === false) {
    return [locale]
  }
  const own = entriesOf(localization).find(({ code }) => code === locale)?.fallbackLocale
  const rest = own ? (Array.isArray(own) ? own : [own]) : [localization.defaultLocale]
  return [...new Set([locale, ...rest])]
}

const LOOKS_LIKE_LOCALE = /^[a-z]{2,3}(?:[-_][a-z0-9]+)*$/i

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
    const childNames = dataFields(field.fields ?? []).map(({ name }) => name)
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
 * is stored for the others stays readable. A group whose field names are all locale codes is
 * misread as one.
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
  return keys.every((key) => codes.includes(key)) || hasRemovedLocales(value, codes, field)
}

/**
 * One locale of a localized field's stored value, by Payload's afterRead rule (promise.js:57-88):
 * the value is replaced only when it is null or undefined, or `''` on a text or textarea field,
 * and only by the first of the other locales in `chain` that is not null, undefined or `''`,
 * when that is truthy.
 */
const readLocale = (field: DataField, byLocale: JsonObject, chain: readonly string[]): unknown => {
  const [locale = '', ...fallbacks] = chain
  const own = byLocale[locale]
  const replaceable =
    own === null ||
    own === undefined ||
    (own === '' && (field.type === 'text' || field.type === 'textarea'))
  if (!replaceable) {
    return own
  }
  const fallback = fallbacks
    .map((code) => byLocale[code])
    .find((entry) => entry !== undefined && entry !== null && entry !== '')
  return fallback ? fallback : own
}

/**
 * The id of each row. Payload merges locales by row id, so a hand-written row without one gets
 * its index, with a suffix when another row has that id. The same rows always get the same ids.
 */
const rowIds = (rows: readonly unknown[]): unknown[] => {
  const ids = rows.map((row) => asObject(row).id ?? null)
  const taken = new Set(ids.filter((id) => id !== null).map(String))
  return ids.map((stored, index) => {
    if (stored !== null) {
      return stored
    }
    let id = String(index)
    while (taken.has(id)) {
      id = `${id}-${index}`
    }
    taken.add(id)
    return id
  })
}

type EachNested = (fields: readonly FieldShape[], data: JsonObject) => JsonObject

/** Applies `each` to the nested data of a group, array or blocks value; other values unchanged. */
export const mapNested = (
  field: DataField,
  value: unknown,
  each: EachNested,
  giveRowIds = false,
): unknown => {
  if (field.type === 'group') {
    return each(field.fields ?? [], asObject(value))
  }
  if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
    const ids = giveRowIds ? rowIds(value) : null
    return value.map((row: unknown, index) => {
      const data = asObject(row)
      const fields = rowFields(field, data)
      return fields ? each(fields, ids ? { ...data, id: ids[index] } : data) : row
    })
  }
  return value
}

/**
 * `stored` in one locale. A localized field falls back along `fallbackChain` by Payload's rule
 * (see `readLocale`); fields inside a localized field are read
 * as plain, as Payload does. Missing values get `emptyValue`. `options` null: no locale handling.
 * Unknown keys are kept.
 */
export const flattenData = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  options: LocaleOptions | null,
): JsonObject => {
  const codes = options ? localeCodes(options.localization) : []
  const chain = options ? fallbackChain(options.localization, options.locale) : []
  const walk = (
    fieldList: readonly FieldShape[],
    data: JsonObject,
    insideLocalized: boolean,
  ): JsonObject => {
    const out: JsonObject = { ...data }
    for (const field of dataFields(fieldList)) {
      let value = data[field.name]
      const localized = options !== null && !!field.localized && !insideLocalized
      if (localized && isLocaleObject(value, codes, field)) {
        value = readLocale(field, value, chain)
      }
      out[field.name] =
        value === undefined
          ? emptyValue(field)
          : mapNested(field, value, (childFields, childData) =>
              walk(childFields, childData, insideLocalized || localized),
            )
    }
    return out
  }
  return walk(fields, stored, false)
}

/**
 * Converts values whose field changed `localized`: a plain value on a localized field becomes
 * `{ [defaultLocale]: value }`; a locale object on an unlocalized field becomes its
 * `defaultLocale` value. No-op without localization. Unknown keys are kept.
 */
export const convertLocalized = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  localization: Localization,
): JsonObject => {
  if (!localization) {
    return stored
  }
  const codes = localeCodes(localization)
  const { defaultLocale } = localization
  const walk = (
    fieldList: readonly FieldShape[],
    data: JsonObject,
    insideLocalized: boolean,
  ): JsonObject => {
    const out: JsonObject = { ...data }
    for (const field of dataFields(fieldList)) {
      if (!(field.name in data)) {
        continue
      }
      const value = data[field.name]
      if (field.localized && !insideLocalized) {
        const byLocale = isLocaleObject(value, codes, field) ? value : { [defaultLocale]: value }
        out[field.name] = Object.fromEntries(
          Object.entries(byLocale).map(([code, entry]) => [
            code,
            mapNested(
              field,
              entry,
              (childFields, childData) => walk(childFields, childData, true),
              true,
            ),
          ]),
        )
      } else {
        // A json value holds any keys, so locale codes among them do not make it a locale object.
        const hasLocaleKeys =
          isLocaleObject(value, codes, field) && (field.type !== 'json' || isImageField(field))
        const plain = hasLocaleKeys ? value[defaultLocale] : value
        out[field.name] = mapNested(
          field,
          plain,
          (childFields, childData) => walk(childFields, childData, insideLocalized),
          true,
        )
      }
    }
    return out
  }
  return walk(fields, stored, false)
}

/**
 * The inverse of `flattenData` for one locale: `data` (one locale) written into `stored`
 * (all locales), other locales untouched. Array rows are matched by index. Used for the preview;
 * the server merges with Payload's own traversal.
 */
export const setLocaleData = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  data: JsonObject,
  locale: string,
  localization: Localization,
): JsonObject => {
  const codes = localeCodes(localization)
  const defaultLocale = localization ? localization.defaultLocale : ''
  const walk = (
    fieldList: readonly FieldShape[],
    storedData: JsonObject,
    incoming: JsonObject,
  ): JsonObject => {
    const out: JsonObject = { ...storedData }
    for (const field of dataFields(fieldList)) {
      if (!(field.name in incoming)) {
        continue
      }
      const storedValue = storedData[field.name]
      const incomingValue = incoming[field.name]
      if (localization && field.localized) {
        let base: JsonObject = {}
        if (isLocaleObject(storedValue, codes, field)) {
          base = storedValue
        } else if (storedValue !== undefined) {
          base = { [defaultLocale]: storedValue }
        }
        out[field.name] = { ...base, [locale]: incomingValue }
      } else if (field.type === 'group') {
        out[field.name] = walk(field.fields ?? [], asObject(storedValue), asObject(incomingValue))
      } else if (
        (field.type === 'array' || field.type === 'blocks') &&
        Array.isArray(incomingValue)
      ) {
        const rows: unknown[] = Array.isArray(storedValue) ? storedValue : []
        out[field.name] = incomingValue.map((row: unknown, index) => {
          const childFields = rowFields(field, asObject(row))
          return childFields ? walk(childFields, asObject(rows[index]), asObject(row)) : row
        })
      } else {
        out[field.name] = incomingValue
      }
    }
    return out
  }
  return walk(fields, stored, data)
}

/**
 * `merged` with the values `stored` holds for locales the config no longer has. Payload's merge
 * writes configured locales only; without this a save would delete the others. Rows are matched
 * by id. Fields inside a localized field belong to that field's locale entry.
 */
export const keepRemovedLocales = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  merged: JsonObject,
  localization: Localization,
): JsonObject => {
  if (!localization) {
    return merged
  }
  const codes = localeCodes(localization)
  const walk = (
    fieldList: readonly FieldShape[],
    storedData: JsonObject,
    mergedData: JsonObject,
  ): JsonObject => {
    const out: JsonObject = { ...mergedData }
    for (const field of dataFields(fieldList)) {
      const storedValue = storedData[field.name]
      const mergedValue = mergedData[field.name]
      if (field.localized) {
        if (isLocaleObject(storedValue, codes, field)) {
          const removed = Object.entries(storedValue).filter(([code]) => !codes.includes(code))
          if (removed.length > 0) {
            out[field.name] = { ...Object.fromEntries(removed), ...asObject(mergedValue) }
          }
        }
      } else if (field.type === 'group' && isObject(mergedValue)) {
        out[field.name] = walk(field.fields ?? [], asObject(storedValue), mergedValue)
      } else if (Array.isArray(mergedValue) && Array.isArray(storedValue)) {
        const storedRows = storedValue.map(asObject)
        out[field.name] = mergedValue.map((row: unknown) => {
          const data = asObject(row)
          const childFields =
            field.type === 'array' || field.type === 'blocks' ? rowFields(field, data) : undefined
          const storedRow = storedRows.find(({ id }) => id !== undefined && id === data.id)
          return childFields && storedRow ? walk(childFields, storedRow, data) : row
        })
      }
    }
    return out
  }
  return walk(fields, stored, merged)
}
