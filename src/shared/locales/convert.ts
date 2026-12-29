import type { Localization } from '../../types.js'
import { type DataField, dataFields, type FieldShape, isImageField, rowFields } from '../fields.js'
import { isInPlaceOfGroup, isObject, type JsonObject } from '../objects.js'
import { fallbackChain, localeCodes } from './config.js'
import { isLocaleObject, isUnset, readLocale } from './reading.js'
import { isRowId, mapNested } from './rows.js'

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
