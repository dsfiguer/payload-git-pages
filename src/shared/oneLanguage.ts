import { type DataField, dataFields, type FieldShape, isImageField } from './fields.js'
import { isLocaleObject, isUnset, LOOKS_LIKE_LOCALE, mapNested, readLocale } from './locales.js'
import { isObject, type JsonObject, isInPlaceOfGroup } from './objects.js'

/** Fields and the data stored for them. */
type Part = { data: JsonObject; fields: readonly FieldShape[] }

const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })

/** Two letters only: `src`, `alt` and `nav` are languages too, but more often names of fields. */
const isLanguage = (key: string): boolean => {
  const [language = ''] = key.split(/[-_]/)
  return /^[a-z]{2}$/i.test(language) && languageNames.of(language) !== undefined
}

const isPlainJson = (field: DataField): boolean => field.type === 'json' && !isImageField(field)

/** Whether an entry of an object can be a whole value of `field`, whose own value is an object. */
const isWholeValue = (field: DataField, entry: unknown): boolean => {
  if (field.type === 'richText') {
    return Array.isArray(entry) || (isObject(entry) && 'root' in entry)
  }
  if (isImageField(field)) {
    return isObject(entry) && 'src' in entry
  }
  const names = dataFields(field.fields ?? []).map(({ name }) => name)
  return isObject(entry) && names.some((name) => name in entry)
}

/**
 * Whether `value` was stored by language while the site had localization. `known` are the
 * languages of the page's other values. A value that is missed stays in the file, but one taken
 * for languages by mistake loses its other keys at the next save, so a field that is not localized
 * needs known languages only.
 */
const isByLanguage = (
  field: DataField,
  value: unknown,
  known: ReadonlySet<string>,
): value is JsonObject => {
  if (!isObject(value)) {
    return false
  }
  const keys = Object.keys(value)
  const areKnown = keys.length > 0 && keys.every((key) => known.has(key))
  if (isPlainJson(field)) {
    return (
      !!field.localized &&
      keys.some((key) => known.has(key)) &&
      keys.every((key) => known.has(key) || isLanguage(key))
    )
  }
  if (
    !isLocaleObject(value, [], { ...field, localized: true }) ||
    !(areKnown || (field.localized && keys.every((key) => LOOKS_LIKE_LOCALE.test(key))))
  ) {
    return false
  }
  if (field.type !== 'group' && field.type !== 'richText' && !isImageField(field)) {
    return true
  }
  const entries = Object.values(value).filter((entry) => entry !== null)
  if (entries.length === 0) {
    return areKnown
  }
  // A group's own child groups may have fields of the same names, so the keys must be languages.
  return (
    entries.some((entry) => isWholeValue(field, entry)) &&
    (field.type !== 'group' || keys.every((key) => known.has(key) || isLanguage(key)))
  )
}

/** `data` with each value stored by language replaced by what `read` returns for it. */
const mapByLanguage = (
  { data, fields }: Part,
  known: ReadonlySet<string>,
  read: (field: DataField, byLanguage: JsonObject) => unknown,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    if (field.name in data) {
      const value = data[field.name]
      // As `convertLocalized` does: kept as stored, so that a save does not write it empty.
      if (field.type === 'group' && isInPlaceOfGroup(value)) {
        continue
      }
      out[field.name] = mapNested(
        field,
        isByLanguage(field, value, known) ? read(field, value) : value,
        (childFields, childData) =>
          mapByLanguage({ data: childData, fields: childFields }, known, read),
      )
    }
  }
  return out
}

const isEmptyList = (value: unknown): boolean => Array.isArray(value) && value.length === 0

/** How many values each language has in `parts`. */
const countLanguages = (
  parts: readonly Part[],
  known: ReadonlySet<string>,
): Map<string, number> => {
  const counts = new Map<string, number>()
  const count = (field: DataField, byLanguage: JsonObject): null => {
    for (const [language, value] of Object.entries(byLanguage)) {
      const isEmpty = isUnset(field, value) || value === '' || isEmptyList(value)
      counts.set(language, (counts.get(language) ?? 0) + (isEmpty ? 0 : 1))
      mapNested(field, value, (fields, data) => mapByLanguage({ data, fields }, known, count))
    }
    return null
  }
  for (const part of parts) {
    mapByLanguage(part, known, count)
  }
  return counts
}

/**
 * The data of `parts`, one page, for a site that no longer has localization. Nothing says which
 * language was the default, so `preferred` is read, else the one with the most values, the first
 * by code when several have as many. A value it lacks is read in the next language; an empty list
 * counts as lacking, as a save would delete the rows of the others.
 */
export const readOneLanguage = (parts: readonly Part[], preferred?: string): JsonObject[] => {
  const known = new Set(countLanguages(parts, new Set()).keys())
  const byCount = [...countLanguages(parts, known)]
    // A copy, so sorting changes nothing shared; `toSorted` needs a newer lib than ES2022.
    // oxlint-disable-next-line unicorn/no-array-sort
    .sort(([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1))
    .map(([language]) => language)
  const chain = preferred === undefined ? byCount : [...new Set([preferred, ...byCount])]
  const read = (field: DataField, byLanguage: JsonObject): unknown => {
    const filled = Object.fromEntries(
      Object.entries(byLanguage).filter(([, value]) => !isEmptyList(value)),
    )
    return readLocale(field, filled, chain) ?? readLocale(field, byLanguage, chain) ?? null
  }
  return parts.map((part) => mapByLanguage(part, known, read))
}
