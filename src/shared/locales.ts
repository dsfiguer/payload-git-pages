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

/**
 * A stored locale-keyed value: a non-empty object whose keys are all locale codes.
 * A group whose field names are all locale codes is misread as one.
 */
export const isLocaleObject = (value: unknown, codes: readonly string[]): value is JsonObject =>
  isObject(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every((key) => codes.includes(key))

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

// Payload merges locales by row id, so a hand-written row without one gets its index.
const withRowId = (row: unknown, index: number): JsonObject => {
  const data = asObject(row)
  return data.id == null ? { ...data, id: String(index) } : data
}

type EachNested = (fields: readonly FieldShape[], data: JsonObject) => JsonObject

/** Applies `each` to the nested data of a group, array or blocks value; other values unchanged. */
const mapNested = (
  field: DataField,
  value: unknown,
  each: EachNested,
  giveRowIds = false,
): unknown => {
  const toRow = (row: unknown, index: number): JsonObject =>
    giveRowIds ? withRowId(row, index) : asObject(row)
  if (field.type === 'group') {
    return each(field.fields ?? [], asObject(value))
  }
  if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
    return value.map((row: unknown, index) => {
      const fields = rowFields(field, asObject(row))
      return fields ? each(fields, toRow(row, index)) : row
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
      if (localized && isLocaleObject(value, codes)) {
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
        const byLocale = isLocaleObject(value, codes) ? value : { [defaultLocale]: value }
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
          isLocaleObject(value, codes) && (field.type !== 'json' || isImageField(field))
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
        if (isLocaleObject(storedValue, codes)) {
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
