import {
  type DataField,
  dataFields,
  type FieldError,
  type FieldShape,
  rowFields,
} from './fields.js'
import { isObject, type JsonObject } from './objects.js'
import { isReferenceField, readReference } from './references.js'

export const INVALID_INPUT_MESSAGE = 'This field has an invalid input.'

const TEXT_LIKE_FIELD_TYPES = new Set([
  'code',
  'date',
  'email',
  'radio',
  'select',
  'text',
  'textarea',
])

/** Numbers pass, as in Payload: a hand-written `2024` in a text field is readable. */
const isTextLike = (field: DataField, value: unknown): boolean =>
  typeof value !== 'object' ||
  // A static `defaultValue` of a date field.
  (field.type === 'date' && value instanceof Date) ||
  (field.hasMany === true &&
    Array.isArray(value) &&
    value.every((entry) => typeof entry !== 'object'))

/** `''` passes, as Payload's form sends it for an emptied field. */
const isReferenceValue = (field: DataField, value: unknown): boolean =>
  field.hasMany && Array.isArray(value)
    ? value.every((entry) => readReference(field, entry) !== null)
    : value === '' || readReference(field, value) !== null

/**
 * Payload rejects wrong-shaped values (an object in an array field, an array in a number field)
 * only from 3.90; below that they reach field hooks that assume the right shape. So the plugin
 * checks: array and blocks values must be arrays of objects (or a number, Payload's form-state
 * row count, read as empty by `emptyRowCounts`), block rows of a known type, and number and
 * text-like values not objects (lists of plain values pass with `hasMany`). Relationship and
 * upload values must be ids, or `{ relationTo, value }` for a field with several collections.
 * `null` and missing values are fine. Walks groups, rows and blocks.
 */
export const checkValueShape = (
  fields: readonly FieldShape[],
  data: unknown,
  path: string,
  message: string = INVALID_INPUT_MESSAGE,
): FieldError[] => {
  if (!isObject(data)) {
    return []
  }
  const errors: FieldError[] = []
  for (const field of dataFields(fields)) {
    const value = data[field.name]
    const fieldPath = `${path}.${field.name}`
    if (value === null || value === undefined) {
      continue
    }
    if (field.type === 'array' || field.type === 'blocks') {
      if (typeof value === 'number') {
        continue
      }
      if (!Array.isArray(value) || !value.every(isObject)) {
        errors.push({ message, path: fieldPath })
        continue
      }
      value.forEach((row, index) => {
        const rowPath = `${fieldPath}.${index}`
        const childFields = rowFields(field, row)
        errors.push(
          ...(childFields
            ? checkValueShape(childFields, row, rowPath, message)
            : [{ message, path: rowPath }]),
        )
      })
    } else if (field.type === 'number') {
      if (typeof value === 'object' && !(field.hasMany && Array.isArray(value))) {
        errors.push({ message, path: fieldPath })
      }
    } else if (TEXT_LIKE_FIELD_TYPES.has(field.type)) {
      if (!isTextLike(field, value)) {
        errors.push({ message, path: fieldPath })
      }
    } else if (isReferenceField(field)) {
      if (!isReferenceValue(field, value)) {
        errors.push({ message, path: fieldPath })
      }
    } else if (field.type === 'group') {
      errors.push(...checkValueShape(field.fields ?? [], value, fieldPath, message))
    }
  }
  return errors
}

/**
 * `data` with every array and blocks value that is a number turned into `[]`: the form-state
 * row count Payload's own beforeValidate reads as empty (promise.js:43, for 0). Run after
 * `checkValueShape`, before Payload's traversal. Walks groups, rows and blocks.
 */
export const emptyRowCounts = (fields: readonly FieldShape[], data: JsonObject): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const value = out[field.name]
    if (field.type === 'array' || field.type === 'blocks') {
      if (typeof value === 'number') {
        out[field.name] = []
      } else if (Array.isArray(value)) {
        out[field.name] = value.map((row: unknown) => {
          const childFields = isObject(row) ? rowFields(field, row) : undefined
          return childFields && isObject(row) ? emptyRowCounts(childFields, row) : row
        })
      }
    } else if (field.type === 'group' && isObject(value)) {
      out[field.name] = emptyRowCounts(field.fields ?? [], value)
    }
  }
  return out
}
