import { dataFields, type FieldError, type FieldShape, rowFields } from './fields.js'
import { isObject, type JsonObject } from './objects.js'

export const INVALID_INPUT_MESSAGE = 'This field has an invalid input.'

/**
 * Payload rejects wrong-shaped values (an object in an array field, an array in a number field)
 * only from 3.90; below that they reach field hooks that assume the right shape. So the plugin
 * checks: array and blocks values must be arrays of objects (or a number, Payload's form-state
 * row count, read as empty by `emptyRowCounts`), number values not objects unless `hasMany`.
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
        errors.push(
          ...checkValueShape(rowFields(field, row) ?? [], row, `${fieldPath}.${index}`, message),
        )
      })
    } else if (field.type === 'number') {
      if (typeof value === 'object' && !(field.hasMany && Array.isArray(value))) {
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
