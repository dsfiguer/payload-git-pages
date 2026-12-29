import {
  blankValue,
  type DataField,
  dataFields,
  emptyValue,
  hasStaticDefault,
  type FieldShape,
  initialValue,
  unsetValue,
} from '../fields.js'
import type { JsonObject } from '../objects.js'
import { fallbackChain, localeCodes, type LocaleOptions } from './config.js'
import { isLocaleObject, isUnset, readLocale } from './reading.js'
import { mapNested } from './rows.js'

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
