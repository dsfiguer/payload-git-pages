import type { ImageValue } from '../types.js'
import { dataFields, type FieldError, type FieldShape, isImageField, rowFields } from './fields.js'
import { isPlainFilename } from './layout.js'
import {
  asObject,
  isEmptyValue,
  isFiniteNumberOrNull,
  isObject,
  type JsonObject,
} from './objects.js'

export const NOT_AN_IMAGE_MESSAGE = 'Choose an uploaded image.'

/**
 * The error for `value` unless it is empty or an ImageValue whose file is in the media folder
 * (`src` under `mediaPrefix`). Other keys, such as an older version's `mediaId`, are ignored.
 */
export const imageError = (value: unknown, mediaPrefix: string): null | string => {
  if (isEmptyValue(value)) {
    return null
  }
  const valid =
    isObject(value) &&
    typeof value.src === 'string' &&
    value.src.startsWith(mediaPrefix) &&
    isPlainFilename(value.src.slice(mediaPrefix.length)) &&
    typeof value.alt === 'string' &&
    [value.width, value.height, value.focalX, value.focalY].every(isFiniteNumberOrNull)
  return valid ? null : NOT_AN_IMAGE_MESSAGE
}

const numberOrNull = (value: unknown): null | number =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** `value` trimmed to an ImageValue: keys of older versions (`mediaId`) are dropped. Null for a non-object. */
export const toImageValue = (value: unknown): ImageValue | null => {
  if (!isObject(value)) {
    return null
  }
  return {
    alt: typeof value.alt === 'string' ? value.alt : '',
    focalX: numberOrNull(value.focalX),
    focalY: numberOrNull(value.focalY),
    height: numberOrNull(value.height),
    src: typeof value.src === 'string' ? value.src : '',
    width: numberOrNull(value.width),
  }
}

/**
 * Checks the image values in one locale's data, by content path, and trims each to an
 * ImageValue. Returns a copy; `data` is not changed.
 */
export const checkImages = (
  fields: readonly FieldShape[],
  data: unknown,
  path: string,
  mediaPrefix: string,
  errors: FieldError[],
): JsonObject => {
  const out = { ...asObject(data) }
  for (const field of dataFields(fields)) {
    const value = out[field.name]
    const fieldPath = `${path}.${field.name}`
    if (isImageField(field)) {
      const message = imageError(value, mediaPrefix)
      if (message) {
        errors.push({ message, path: fieldPath })
      } else if (isObject(value)) {
        out[field.name] = toImageValue(value)
      }
    } else if (field.type === 'group') {
      out[field.name] = checkImages(field.fields ?? [], value, fieldPath, mediaPrefix, errors)
    } else if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
      out[field.name] = value.map((row: unknown, index) =>
        isObject(row)
          ? checkImages(
              rowFields(field, row) ?? [],
              row,
              `${fieldPath}.${index}`,
              mediaPrefix,
              errors,
            )
          : row,
      )
    }
  }
  return out
}
