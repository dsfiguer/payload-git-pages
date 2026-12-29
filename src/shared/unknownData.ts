import type { Localization } from '../types.js'
import { type DataField, dataFields, type FieldShape, rowFields } from './fields.js'
import { stableStringify } from './json.js'
import { flattenData, isLocaleObject, localeCodes, ROW_KEYS } from './locales.js'
import { asObject, isInPlaceOfGroup, isObject, type JsonObject } from './objects.js'

/** Payload's own keys of a row of `field`; in a group or section they are data like any other. */
const rowKeysOf = (field: DataField): readonly string[] =>
  field.type === 'blocks' ? ROW_KEYS : ['id']

const unknownNames = (
  fields: readonly FieldShape[],
  data: JsonObject,
  ownKeys: readonly string[],
): string[] => {
  const known = new Set([...ownKeys, ...dataFields(fields).map(({ name }) => name)])
  return Object.keys(data).filter((key) => !known.has(key))
}

/** `data` of one locale without the block rows whose type no block of the field has. */
export const withoutUnknownRows = (
  fields: readonly FieldShape[],
  data: JsonObject,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const value = out[field.name]
    if (field.type === 'group' && isObject(value)) {
      out[field.name] = withoutUnknownRows(field.fields ?? [], value)
    } else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
      out[field.name] = value.flatMap((row: unknown) => {
        const childFields = isObject(row) ? rowFields(field, row) : undefined
        return childFields && isObject(row) ? [withoutUnknownRows(childFields, row)] : []
      })
    }
  }
  return out
}

const withoutEmpty = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map(withoutEmpty) : undefined
  }
  if (isObject(value)) {
    const entries = Object.entries(value).flatMap(([key, entry]) => {
      const kept = withoutEmpty(entry)
      return kept === undefined ? [] : [[key, kept]]
    })
    return entries.length > 0 ? Object.fromEntries(entries) : undefined
  }
  return value === null || value === '' || value === false ? undefined : value
}

/**
 * Whether each value in `value` is the one the form starts with. A localized field's value is
 * one per locale here, and each has to be.
 */
const isAsStarted = (value: unknown, start: unknown, codes: readonly string[]): boolean => {
  if (value === undefined || stableStringify(value) === stableStringify(start)) {
    return true
  }
  if (!isObject(value)) {
    return false
  }
  return Object.keys(value).every((key) => codes.includes(key))
    ? Object.values(value).every((entry) => isAsStarted(entry, start, codes))
    : Object.entries(value).every(([key, entry]) => isAsStarted(entry, asObject(start)[key], codes))
}

/** `value` without empty values and row ids, which differ between two starts of the same form. */
const comparableData = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.length > 0 ? value.map((entry) => comparableData(entry) ?? {}) : undefined
  }
  if (isObject(value)) {
    const entries = Object.entries(value).flatMap(([key, entry]) => {
      const kept = key === 'id' ? undefined : comparableData(entry)
      return kept === undefined ? [] : [[key, kept]]
    })
    return entries.length > 0 ? Object.fromEntries(entries) : undefined
  }
  return value === null || value === '' || value === false ? undefined : value
}

/** Whether a saved group holds only what the editor's form starts it with. */
const isUntouchedGroup = (
  fields: readonly FieldShape[],
  value: unknown,
  codes: readonly string[],
): boolean =>
  isAsStarted(comparableData(value), comparableData(flattenData(fields, {}, null)), codes)

/**
 * `after` with the stored rows of unknown types, which the editor never had, each behind the row
 * it followed in the file. Any already in `after`, as in a locale the save carried over whole,
 * are replaced by these.
 */
const keepUnknownRows = (
  field: DataField,
  before: readonly JsonObject[],
  after: readonly unknown[],
): unknown[] => {
  const isKnown = (row: unknown): boolean => rowFields(field, asObject(row)) !== undefined
  const out = after.filter(isKnown)
  const placeOf = (row: JsonObject): number => {
    if (!isKnown(row)) {
      return out.indexOf(row)
    }
    return row.id === undefined ? -1 : out.findIndex((kept) => asObject(kept).id === row.id)
  }
  before.forEach((row, index) => {
    if (isKnown(row)) {
      return
    }
    let at = 0
    for (let previous = index - 1; previous >= 0 && at === 0; previous -= 1) {
      at = placeOf(before[previous] ?? {}) + 1
    }
    out.splice(at, 0, row)
  })
  return out
}

/**
 * The paths under `path` of stored data no field shows, at any level. Without row index or locale,
 * so data that every row holds is listed once.
 */
export const unknownPaths = (
  fields: readonly FieldShape[],
  data: JsonObject,
  path: string,
  localization: Localization,
  ownKeys: readonly string[] = [],
): string[] => {
  const codes = localeCodes(localization)
  const pathsIn = (field: DataField, value: unknown, fieldPath: string): string[] => {
    if (localization && field.localized && isLocaleObject(value, codes, field)) {
      return Object.values(value).flatMap((entry) =>
        pathsIn({ ...field, localized: false }, entry, fieldPath),
      )
    }
    if (field.type === 'group') {
      if (isInPlaceOfGroup(value)) {
        return [fieldPath]
      }
      return unknownPaths(field.fields ?? [], asObject(value), fieldPath, localization)
    }
    if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
      return value.flatMap((row: unknown) => {
        const rowData = asObject(row)
        const childFields = rowFields(field, rowData)
        return childFields
          ? unknownPaths(childFields, rowData, fieldPath, localization, rowKeysOf(field))
          : [`${fieldPath}.${String(rowData.blockType)}`]
      })
    }
    return []
  }
  return [
    ...new Set([
      ...unknownNames(fields, data, ownKeys).map((name) => `${path}.${name}`),
      ...dataFields(fields).flatMap((field) =>
        pathsIn(field, data[field.name], `${path}.${field.name}`),
      ),
    ]),
  ]
}

/**
 * `merged` with the data in groups and rows of `stored` that no field shows: unknown keys, rows
 * of unknown block types, and a value in place of a group that was left as it was. Payload's
 * merge writes the fields it knows only; without this a save would delete the rest. Rows are
 * matched by id.
 */
export const keepUnknownData = (
  fields: readonly FieldShape[],
  stored: JsonObject,
  merged: JsonObject,
  localization: Localization,
): JsonObject => {
  const codes = localeCodes(localization)
  const keepIn = (
    childFields: readonly FieldShape[],
    before: JsonObject,
    after: JsonObject,
    ownKeys: readonly string[],
  ): JsonObject => ({
    ...Object.fromEntries(
      unknownNames(childFields, before, ownKeys).map((name) => [name, before[name]]),
    ),
    ...keepUnknownData(childFields, before, after, localization),
  })
  const keep = (field: DataField, before: unknown, after: unknown): unknown => {
    if (
      localization &&
      field.localized &&
      isLocaleObject(before, codes, field) &&
      isObject(after)
    ) {
      const plain = { ...field, localized: false }
      return Object.fromEntries(
        Object.entries(after).map(([code, entry]) => [code, keep(plain, before[code], entry)]),
      )
    }
    if (field.type === 'group') {
      if (isInPlaceOfGroup(before)) {
        return isUntouchedGroup(field.fields ?? [], after, codes) ? before : after
      }
      return isObject(before) && isObject(after)
        ? keepIn(field.fields ?? [], before, after, [])
        : after
    }
    if (
      (field.type === 'array' || field.type === 'blocks') &&
      Array.isArray(before) &&
      Array.isArray(after)
    ) {
      const beforeRows = before.map(asObject)
      const rows = after.map((row: unknown) => {
        const rowData = asObject(row)
        const childFields = rowFields(field, rowData)
        const beforeRow = beforeRows.find(
          ({ blockType, id }) =>
            id !== undefined && id === rowData.id && blockType === rowData.blockType,
        )
        return childFields && beforeRow
          ? keepIn(childFields, beforeRow, rowData, rowKeysOf(field))
          : row
      })
      return keepUnknownRows(field, beforeRows, rows)
    }
    return after
  }
  const out: JsonObject = { ...merged }
  for (const field of dataFields(fields)) {
    if (field.name in merged) {
      out[field.name] = keep(field, stored[field.name], merged[field.name])
    }
  }
  return out
}
