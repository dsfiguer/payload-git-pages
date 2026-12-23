import type { DataField, FieldShape, SectionShape } from '../shared/fields.js'
import { dataFields, rowFields } from '../shared/fields.js'
import { asObject, type JsonObject } from '../shared/objects.js'
import { seoFields } from '../shared/seo.js'
import type { SiteDocument, StoredContent } from '../types.js'

const rowsOf = (field: DataField, value: unknown): unknown => {
  if (value === null) {
    return null
  }
  if (!Array.isArray(value)) {
    // Payload's form holds an array or blocks field without rows as its row count, `0`.
    return []
  }
  return value.map((row: unknown) => {
    const fields = rowFields(field, asObject(row))
    return fields ? formValues(fields, asObject(row)) : row
  })
}

/**
 * Payload form values as page data: an empty array or blocks field is held as its row count,
 * `0`, and becomes `[]`. Null, for a locale that inherits the rows, and other values are unchanged.
 */
export const formValues = (fields: readonly FieldShape[], data: JsonObject): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const value = data[field.name]
    if (value === undefined) {
      continue
    }
    if (field.type === 'group') {
      out[field.name] = formValues(field.fields ?? [], asObject(value))
    } else if (field.type === 'array' || field.type === 'blocks') {
      out[field.name] = rowsOf(field, value)
    }
  }
  return out
}

/** The form's data (`getData()`, one locale) as page content: `formValues` on every section and, on a page, SEO. */
export const pageFormValues = (
  data: JsonObject,
  page: SiteDocument,
  sectionShapes: readonly SectionShape[],
): StoredContent => {
  const sections: StoredContent['sections'] = {}
  for (const { id, type } of page.sections) {
    const shape = sectionShapes.find(({ slug }) => slug === type)
    sections[id] = shape ? formValues(shape.fields, asObject(asObject(data.sections)[id])) : {}
  }
  return page.kind === 'page'
    ? { sections, seo: formValues(seoFields, asObject(data.seo)) }
    : { sections }
}
