import type { Localization } from '../types.js'
import {
  blankValue,
  type DataField,
  dataFields,
  emptyValue,
  hasStaticDefault,
  type FieldShape,
  initialValue,
  isImageField,
  rowFields,
  unsetValue,
} from './fields.js'
import { asObject, isInPlaceOfGroup, isObject, type JsonObject } from './objects.js'

/** The keys of a row that are Payload's own, not fields. */
export const ROW_KEYS: readonly string[] = ['blockName', 'blockType', 'id']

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

const isRowId = (id: unknown): boolean =>
  (typeof id === 'string' && id !== '') || (typeof id === 'number' && id !== 0)

/**
 * The id of each row. Payload merges rows by id, taking the first that has it, so a hand-written
 * row without a usable id, or with that of a row before it, gets its index, with a suffix when
 * another row has that id. The same rows always get the same ids.
 */
const rowIds = (rows: readonly JsonObject[]): unknown[] => {
  const ids = rows.map(({ id }) => id)
  const taken = new Set(ids.filter(isRowId).map(String))
  return ids.map((stored, index) => {
    if (isRowId(stored) && ids.findIndex((id) => String(id) === String(stored)) === index) {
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

/**
 * Applies `each` to the nested data of a group, array or blocks value; other values unchanged.
 * An entry of a list that is no row, which only a hand edit makes, is left out.
 */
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
    const rows = value.filter(isObject)
    const ids = giveRowIds ? rowIds(rows) : null
    return rows.map((row, index) => {
      const fields = rowFields(field, row)
      return fields ? each(fields, ids ? { ...row, id: ids[index] } : row) : row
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
      // A default's rows go through it too: their own fields may have defaults. A missing group
      // reads as `{}`, so its localized fields are unset in a form, not empty.
      const startsEmpty = field.type === 'group' && !hasStaticDefault(field)
      out[field.name] = mapNested(
        field,
        value === undefined && !startsEmpty ? emptyValue(field) : value,
        (childFields, childData) => walk(childFields, childData, insideLocalized || localized),
      )
    }
    return out
  }
  return walk(fields, stored, false)
}

/** Whether the value of a field that is not localized, or no longer, is still keyed by locale. */
const isStillByLocale = (
  value: unknown,
  codes: readonly string[],
  field: DataField,
): value is JsonObject =>
  // A json value holds any keys, so locale codes among them do not make it a locale object.
  (field.type !== 'json' || isImageField(field)) && isLocaleObject(value, codes, field)

/**
 * `isStillByLocale` for a field in a group or list that became localized. Only there a json value
 * keyed by locales of the config alone is taken for one: the parent's locales would hide it.
 */
const isInsideByLocale = (
  value: unknown,
  codes: readonly string[],
  field: DataField,
): value is JsonObject =>
  isStillByLocale(value, codes, field) ||
  (field.type === 'json' &&
    isObject(value) &&
    Object.keys(value).length > 0 &&
    Object.keys(value).every((key) => codes.includes(key)))

/** The locales the fields inside a group or rows value are stored in. */
const localesInside = (field: DataField, value: unknown, codes: readonly string[]): string[] => {
  const found: string[] = []
  mapNested(field, value, (childFields, childData) => {
    for (const child of dataFields(childFields)) {
      const childValue = childData[child.name]
      found.push(
        ...(isInsideByLocale(childValue, codes, child)
          ? Object.keys(childValue)
          : localesInside(child, childValue, codes)),
      )
    }
    return childData
  })
  return found
}

/** A group or rows value whose own fields are stored by locale, read in `chain`'s first locale. */
const readInside = (
  field: DataField,
  value: unknown,
  codes: readonly string[],
  chain: readonly string[],
): unknown =>
  mapNested(field, value, (childFields, childData) => {
    const out: JsonObject = { ...childData }
    for (const child of dataFields(childFields)) {
      const childValue = childData[child.name]
      // Kept as stored, as in `convertLocalized`.
      if (child.type === 'group' && isInPlaceOfGroup(childValue)) {
        continue
      }
      if (isInsideByLocale(childValue, codes, child)) {
        out[child.name] = readLocale(child, childValue, chain)
      } else if (child.name in childData) {
        out[child.name] = readInside(child, childValue, codes, chain)
      }
    }
    return out
  })

/** The rows whose id tells them apart from the others, by id. */
const rowsById = (rows: readonly JsonObject[]): Map<unknown, JsonObject> => {
  const ids = rows.map(({ id }) => id)
  return new Map(
    rows.flatMap((row) =>
      isRowId(row.id) && ids.indexOf(row.id) === ids.lastIndexOf(row.id) ? [[row.id, row]] : [],
    ),
  )
}

/**
 * The row of another locale that translates each of `rows`: the one with its id; when the two
 * lists share no id, as Payload gives each locale's rows ids of their own, the one in its place,
 * if the lists have as many rows of the same types.
 */
const translatedRows = (rows: JsonObject[], others: JsonObject[]): (JsonObject | undefined)[] => {
  const known = rowsById(rows)
  const otherRows = rowsById(others)
  const byId = rows.map(({ id }) => (known.has(id) ? otherRows.get(id) : undefined))
  if (byId.some((row) => row !== undefined)) {
    return byId
  }
  const alike =
    rows.length === others.length &&
    rows.every(({ blockType }, index) => blockType === others[index]?.blockType)
  return alike ? others : []
}

type LocaleData = readonly [code: string, data: JsonObject]

/** `joinLocales` on the fields of a group or row; the first of `byLocale` has its other data. */
const joinData = (
  fields: readonly FieldShape[],
  byLocale: readonly LocaleData[],
  defaultLocale: string,
): JsonObject => {
  const out: JsonObject = { ...byLocale[0]?.[1] }
  for (const child of dataFields(fields)) {
    const entries = byLocale.flatMap(([code, data]) =>
      data[child.name] === undefined ? [] : [[code, data[child.name]]],
    )
    if (entries.length > 0) {
      const childByLocale: JsonObject = Object.fromEntries(entries)
      out[child.name] = child.localized
        ? childByLocale
        : joinLocales(child, childByLocale, defaultLocale)
    }
  }
  return out
}

/**
 * One value of a field that was stored per locale: the default locale's, or where that has none
 * the first other one's, as the next save would delete it. The other locales' values are kept in
 * the fields inside it that are localized now.
 */
const joinLocales = (field: DataField, byLocale: JsonObject, defaultLocale: string): unknown => {
  const { [defaultLocale]: own, ...rest } = byLocale
  const entries = [[defaultLocale, own] as const, ...Object.entries(rest)]
  if (field.type === 'group') {
    const groups = entries.flatMap(([code, data]): LocaleData[] =>
      isObject(data) ? [[code, data]] : [],
    )
    return groups.length > 0 ? joinData(field.fields ?? [], groups, defaultLocale) : own
  }
  if (field.type !== 'array' && field.type !== 'blocks') {
    return own ?? Object.values(rest).find((value) => !isUnset(field, value)) ?? own
  }
  const lists = entries.flatMap(([code, data]) => {
    const rows = Array.isArray(data) ? data.filter(isObject) : []
    return rows.length > 0 ? [{ code, rows }] : []
  })
  const [base, ...others] = lists
  if (!base) {
    return own
  }
  const translations = others.map(({ code, rows }) => ({
    code,
    rows: translatedRows(base.rows, rows),
  }))
  return base.rows.map((row, index) => {
    const childFields = rowFields(field, row)
    const translated = translations.flatMap(({ code, rows }): LocaleData[] => {
      const other = rows[index]
      return other ? [[code, other]] : []
    })
    return childFields
      ? joinData(childFields, [[base.code, row], ...translated], defaultLocale)
      : row
  })
}

/**
 * `stored` with a usable id on every row, and with values whose field changed `localized`
 * converted. A plain value on a localized field becomes the `defaultLocale` one; a group or list
 * whose own fields were localized gets one for each of their locales. A locale object on an
 * unlocalized field becomes its `defaultLocale` value, which keeps the other locales in the fields
 * inside it that are localized now. Unknown keys are kept.
 */
export const convertLocalized = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  localization: Localization,
): JsonObject => {
  const codes = localeCodes(localization)
  const defaultLocale = localization ? localization.defaultLocale : null
  const byLocaleOf = (field: DataField, value: unknown, fallback: string): JsonObject =>
    isLocaleObject(value, codes, field)
      ? value
      : Object.fromEntries(
          [...new Set([fallback, ...localesInside(field, value, codes)])].map((code) => [
            code,
            readInside(field, value, codes, fallbackChain(localization, code)),
          ]),
        )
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
      // Kept as stored: reading it as a group would empty it, and the next save would write that.
      if (field.type === 'group' && isInPlaceOfGroup(value)) {
        continue
      }
      if (defaultLocale !== null && field.localized && !insideLocalized) {
        const byLocale = byLocaleOf(field, value, defaultLocale)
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
        out[field.name] = mapNested(
          field,
          defaultLocale !== null && isStillByLocale(value, codes, field)
            ? insideLocalized
              ? value[defaultLocale]
              : joinLocales(field, value, defaultLocale)
            : value,
          (childFields, childData) => walk(childFields, childData, insideLocalized),
          true,
        )
      }
    }
    return out
  }
  return walk(fields, stored, false)
}

/** What `row` has beside its fields: its id, and a block's type and name. */
const pickRowKeys = (row: JsonObject): JsonObject =>
  Object.fromEntries(ROW_KEYS.flatMap((key) => (key in row ? [[key, row[key]]] : [])))

/**
 * The inverse of `flattenData` for one locale: `data` (one locale) written into `stored`
 * (all locales), other locales untouched. Rows are matched by id. Used for the preview;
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
        } else if (
          storedValue !== undefined &&
          !(field.type === 'group' && isInPlaceOfGroup(storedValue))
        ) {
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
        const storedRows = Array.isArray(storedValue) ? storedValue.map(asObject) : []
        out[field.name] = incomingValue.map((row: unknown) => {
          const rowData = asObject(row)
          const childFields = rowFields(field, rowData)
          const storedRow = storedRows.find(({ id }) => id !== undefined && id === rowData.id)
          return childFields
            ? walk(childFields, { ...storedRow, ...pickRowKeys(rowData) }, rowData)
            : row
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
