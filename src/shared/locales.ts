import type { Localization } from '../types.js'
import {
  blankValue,
  type DataField,
  dataFields,
  emptyValue,
  type FieldShape,
  initialValue,
  isImageField,
  rowFields,
  unsetValue,
} from './fields.js'
import { asObject, isObject, type JsonObject } from './objects.js'

export type LocaleOptions = {
  locale: string
  localization: Localization
  /**
   * Reads the locale's own values, for a form that saves them again. A value it would inherit is
   * null: an empty one of the field's type would be saved as its own and stop the fallback.
   */
  ownValues?: boolean
  /** Keeps a null array or blocks value, which Payload's validation accepts where `[]` may not be. */
  keepNullRows?: boolean
}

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
 * Whether a localized field's value is no value: null, undefined, or `''` on a text or textarea
 * field. A group is an object even when nothing in it is set.
 */
const isUnset = (field: DataField | undefined, value: unknown): boolean => {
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
const readLocale = (field: DataField, byLocale: JsonObject, chain: readonly string[]): unknown => {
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

/** `stored`, a localized field's value, as the form for `chain`'s first locale starts with it. */
const readOwn = (
  field: DataField,
  stored: unknown,
  codes: readonly string[],
  chain: readonly string[],
): unknown => {
  const byLocale = isLocaleObject(stored, codes, field) ? stored : {}
  const own = byLocale === stored ? byLocale[chain[0] ?? ''] : stored
  if (chain.length < 2 || own === '' || !isUnset(field, own)) {
    return own
  }
  return readLocale(field, byLocale, chain) === undefined ? initialValue(field) : unsetValue(field)
}

/** `value`, a group, with the `defaultValue` of each field that is null. */
const fillDefaults = (group: DataField, value: JsonObject): JsonObject => {
  const out: JsonObject = { ...value }
  for (const field of dataFields(group.fields ?? [])) {
    const child = out[field.name]
    if (child === null) {
      out[field.name] = initialValue(field)
    } else if (field.type === 'group' && isObject(child)) {
      out[field.name] = fillDefaults(field, child)
    }
  }
  return out
}

/**
 * A localized group's new `value`. The form shows an inherited group with every field null; the
 * first edit makes the group the locale's own, so its other fields then need their defaults.
 */
const startGroup = (field: DataField, before: unknown, value: unknown): unknown =>
  field.type === 'group' && isObject(value) && isUnset(field, before) && !isUnset(field, value)
    ? fillDefaults(field, value)
    : value

/**
 * `data`, one locale as posted, with `startGroup` on each localized group. `before` is the same
 * locale as the form started with it. Rows are matched by id; new ones are left alone.
 */
export const startGroups = (
  fields: readonly FieldShape[],
  before: JsonObject,
  data: JsonObject,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const value = data[field.name]
    const beforeValue = before[field.name]
    if (field.localized) {
      out[field.name] = startGroup(field, beforeValue, value)
    } else if (field.type === 'group' && isObject(value)) {
      out[field.name] = startGroups(field.fields ?? [], asObject(beforeValue), value)
    } else if (
      (field.type === 'array' || field.type === 'blocks') &&
      Array.isArray(value) &&
      Array.isArray(beforeValue)
    ) {
      const beforeRows = beforeValue.map(asObject)
      out[field.name] = value.map((row: unknown) => {
        const rowData = asObject(row)
        const childFields = rowFields(field, rowData)
        const beforeRow = beforeRows.find(({ id }) => id !== undefined && id === rowData.id)
        return childFields && beforeRow ? startGroups(childFields, beforeRow, rowData) : row
      })
    }
  }
  return out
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
 * as plain, as Payload does. Missing values get `emptyValue`, and a null that no locale replaces
 * the field type's empty value. `options` null: no locale handling. Unknown keys are kept.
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
      if (localized && options.ownValues) {
        value = readOwn(field, value, codes, chain)
      } else if (localized && isLocaleObject(value, codes, field)) {
        value = readLocale(field, value, chain)
      }
      const keepsNull =
        options?.ownValues ||
        (options?.keepNullRows && (field.type === 'array' || field.type === 'blocks'))
      if (value === null && (localized || insideLocalized) && !keepsNull) {
        value = blankValue(field)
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
            entry === null
              ? null
              : mapNested(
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
        const inherits = fallbackChain(localization, locale).length > 1
        out[field.name] = {
          ...base,
          [locale]: inherits ? startGroup(field, base[locale], incomingValue) : incomingValue,
        }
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
