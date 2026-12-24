import type { DocumentContent, SiteDocument } from '../types.js'
import {
  blankValue,
  type DataField,
  dataFields,
  type FieldShape,
  isImageField,
  type SectionShape,
} from './fields.js'
import { toImageValue } from './images.js'
import { mapNested } from './locales.js'
import { asObject, isEmptyValue, isObject, type JsonObject } from './objects.js'
import { isReferenceField } from './references.js'

const isTextLike = (value: unknown): boolean =>
  typeof value === 'string' || typeof value === 'number'

const isFiniteNumber = (value: unknown): boolean =>
  typeof value === 'number' && Number.isFinite(value)

/** Whether a value fits a field that holds plain values, by field type. */
const PLAIN_VALUES: Partial<Record<string, (value: unknown) => boolean>> = {
  checkbox: (value) => typeof value === 'boolean',
  code: isTextLike,
  // A Date comes from a `defaultValue`.
  date: (value) => isTextLike(value) || value instanceof Date,
  email: isTextLike,
  number: isFiniteNumber,
  radio: isTextLike,
  select: isTextLike,
  // Numbers too, as in Payload: a hand-written `2024` is readable.
  text: isTextLike,
  textarea: isTextLike,
}

const isPoint = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 2 && value.every(isFiniteNumber)

const siteImage = (value: unknown): unknown => {
  const image = toImageValue(value)
  return image?.src ? image : null
}

const siteValue = (field: DataField, value: unknown): unknown => {
  if (isImageField(field)) {
    return siteImage(value)
  }
  if (field.type === 'array' || field.type === 'blocks') {
    return Array.isArray(value) ? value : []
  }
  if (field.type === 'richText') {
    return typeof value === 'object' ? value : null
  }
  if (field.type === 'point') {
    return isPoint(value) ? value : null
  }
  const fits = PLAIN_VALUES[field.type]
  if (!fits && !isReferenceField(field)) {
    return value
  }
  if (field.hasMany) {
    const entries: unknown[] = Array.isArray(value) ? value : [value]
    return entries.filter((entry) => !isEmptyValue(entry) && (!fits || fits(entry)))
  }
  const single: unknown = Array.isArray(value) ? (value[0] ?? blankValue(field)) : value
  return single === null || !fits || fits(single) ? single : blankValue(field)
}

const siteData = (
  fields: readonly FieldShape[],
  data: JsonObject,
  localesAsStored: boolean,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const value = data[field.name]
    if (localesAsStored && field.localized && isObject(value)) {
      continue
    }
    out[field.name] = mapNested(field, siteValue(field, value), (childFields, childData) =>
      siteData(childFields, childData, localesAsStored),
    )
  }
  return out
}

/**
 * `content` with every value of the shape its field has now, so a section component can rely on
 * its interface. A file written by hand, or before a field changed, may hold another: a list that
 * is none reads as empty, a single value where `hasMany` was turned on as a list of one, and
 * anything else unusable as no value. The editor and validation read the file as it is, so they
 * can report it. `localesAsStored`: localized values were not read in a locale and stay as they are.
 */
export const siteContent = <Content extends DocumentContent>(
  page: Pick<SiteDocument, 'sections'>,
  sections: readonly SectionShape[],
  content: Content,
  localesAsStored = false,
): Content => {
  const shaped = { ...content.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find(({ slug }) => slug === type)
    if (definition) {
      shaped[id] = siteData(definition.fields, asObject(content.sections[id]), localesAsStored)
    }
  }
  return {
    ...content,
    sections: shaped,
    ...('seo' in content && { seo: { ...content.seo, image: siteImage(content.seo.image) } }),
  }
}
