import type { Localization } from '../types.js'
import { type DataField, dataFields, type FieldShape, rowFields } from './fields.js'
import { isLocaleObject, localeCodes, ROW_KEYS } from './locales.js'
import { asObject, isObject, type JsonObject } from './objects.js'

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
      return unknownPaths(field.fields ?? [], asObject(value), fieldPath, localization)
    }
    if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
      return value.flatMap((row: unknown) => {
        const rowData = asObject(row)
        const childFields = rowFields(field, rowData)
        return childFields
          ? unknownPaths(childFields, rowData, fieldPath, localization, rowKeysOf(field))
          : []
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
 * `merged` with the data in groups and rows of `stored` that no field shows. Payload's merge
 * writes the fields it knows only; without this a save would delete the rest. Rows are matched
 * by id.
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
      return after.map((row: unknown) => {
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
