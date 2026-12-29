import type { Localization } from '../../types.js'
import { type DataField, dataFields, type FieldShape, initialValue, rowFields } from '../fields.js'
import { asObject, isInPlaceOfGroup, isObject, type JsonObject } from '../objects.js'
import { fallbackChain, localeCodes } from './config.js'
import { isLocaleObject, isUnset } from './reading.js'
import { ROW_KEYS } from './rows.js'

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
