import type { SiteDocument, StoredContent } from '../types.js'
import {
  type DataField,
  dataFields,
  type FieldShape,
  isImageField,
  rowFields,
  type SectionShape,
} from './fields.js'
import { toImageValue } from './images.js'
import { asObject, isEmptyValue, type JsonObject } from './objects.js'
import { isReferenceField, readReference } from './references.js'
import { seoFieldsOf } from './seo.js'

export type ChangedFields = {
  /** Content paths of changed fields; a list only when an item was removed or moved. */
  fields: string[]
  /** Content paths of added list items. */
  rows: string[]
  /** Ids of the sections holding a change, and `seo`. */
  sections: string[]
}

/** JSON with sorted keys, so two objects written in another order compare equal. */
const stableText = (value: unknown): string =>
  JSON.stringify(value, (_, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
      : entry,
  )

const comparable = (field: DataField, value: unknown): string => {
  if (field.type === 'checkbox') {
    return String(Boolean(value))
  }
  if (isImageField(field)) {
    const image = toImageValue(value)
    return stableText(image && [image.src, image.alt, image.focalX, image.focalY])
  }
  if (isReferenceField(field)) {
    const entries = (Array.isArray(value) ? value : [value]).filter((entry) => !isEmptyValue(entry))
    return stableText(
      entries.map((entry) => {
        const reference = readReference(field, entry)
        return reference ? [reference.collection, String(reference.id)] : entry
      }),
    )
  }
  return isEmptyValue(value) || (Array.isArray(value) && value.length === 0)
    ? ''
    : stableText(value)
}

const compareRows = (
  field: DataField,
  before: unknown,
  after: unknown,
  path: string,
  found: ChangedFields,
): void => {
  const beforeRows = (Array.isArray(before) ? before : []).map(asObject)
  const afterRows = (Array.isArray(after) ? after : []).map(asObject)
  const byId = new Map(beforeRows.map((row, index) => [row.id ?? index, { index, row }]))
  const kept: number[] = []
  for (const [index, row] of afterRows.entries()) {
    const published = byId.get(row.id ?? index)
    if (!published) {
      found.rows.push(`${path}.${index}`)
      continue
    }
    kept.push(published.index)
    compareFields(rowFields(field, row) ?? [], published.row, row, `${path}.${index}`, found)
  }
  const moved = kept.some((index, position) => index < (kept[position - 1] ?? -1))
  if (moved || kept.length < beforeRows.length) {
    found.fields.push(path)
  }
}

const compareFields = (
  fields: readonly FieldShape[],
  before: JsonObject,
  after: JsonObject,
  path: string,
  found: ChangedFields,
): void => {
  for (const field of dataFields(fields)) {
    const fieldPath = `${path}.${field.name}`
    const [from, to] = [before[field.name], after[field.name]]
    if (field.type === 'group') {
      compareFields(field.fields ?? [], asObject(from), asObject(to), fieldPath, found)
    } else if (field.type === 'array' || field.type === 'blocks') {
      compareRows(field, from, to, fieldPath, found)
    } else if (comparable(field, from) !== comparable(field, to)) {
      found.fields.push(fieldPath)
    }
  }
}

/** What differs from `published` to `current`, both read in one language. */
export const changedFields = (
  page: SiteDocument,
  shapes: readonly SectionShape[],
  published: StoredContent,
  current: StoredContent,
): ChangedFields => {
  const found: ChangedFields = { fields: [], rows: [], sections: [] }
  const compare = (
    id: string,
    fields: readonly FieldShape[],
    before: unknown,
    after: unknown,
    path: string,
  ): void => {
    const count = found.fields.length + found.rows.length
    compareFields(fields, asObject(before), asObject(after), path, found)
    if (found.fields.length + found.rows.length > count) {
      found.sections.push(id)
    }
  }
  for (const { id, type } of page.sections) {
    const shape = shapes.find(({ slug }) => slug === type)
    if (shape) {
      compare(id, shape.fields, published.sections[id], current.sections[id], `sections.${id}`)
    }
  }
  const seoFields = seoFieldsOf(page)
  if (seoFields.length > 0) {
    compare('seo', seoFields, published.seo, current.seo, 'seo')
  }
  return found
}
