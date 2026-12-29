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
import { shownOrder } from './order.js'
import { isReferenceField, readReference } from './references.js'
import { seoFieldsOf } from './seo.js'

export type ChangedFields = {
  /** Content paths of changed fields; a list only when an item was removed. */
  fields: string[]
  /** Sections moved, with the place (from 1) each had. */
  moved: { id: string; was: number }[]
  /** List items moved, by their current path, with the place (from 1) each had. */
  movedRows: { path: string; was: number }[]
  /** Content paths of added list items. */
  rows: string[]
  /** Ids of the sections holding a change, and `seo`. */
  sections: string[]
}

/**
 * The positions in `places` that were moved: those outside the longest run that kept its relative
 * order, so moving one item marks that one and not all it passed.
 */
export const movedPositions = (places: readonly number[]): number[] => {
  // For each position, the longest increasing run that ends there.
  const runs: number[][] = []
  places.forEach((place, position) => {
    let best: number[] = []
    for (let earlier = 0; earlier < position; earlier++) {
      const run = runs[earlier] ?? []
      if ((places[earlier] ?? 0) < place && run.length > best.length) {
        best = run
      }
    }
    runs.push([...best, position])
  })
  const longest = runs.reduce((best, run) => (run.length > best.length ? run : best), [])
  const kept = new Set(longest)
  return places.flatMap((_, position) => (kept.has(position) ? [] : [position]))
}

/** JSON with sorted keys, so two objects written in another order compare equal. */
const stableText = (value: unknown): string =>
  JSON.stringify(value, (_, entry: unknown) =>
    entry && typeof entry === 'object' && !Array.isArray(entry)
      ? // oxlint-disable-next-line unicorn/no-array-sort -- the published types target ES2022
        Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))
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
  // The editor has no rows of unknown block types, so their absence is not a change.
  const beforeRows = (Array.isArray(before) ? before : [])
    .map(asObject)
    .filter((row) => rowFields(field, row) !== undefined)
  const afterRows = (Array.isArray(after) ? after : []).map(asObject)
  const byId = new Map(beforeRows.map((row, index) => [row.id ?? index, { index, row }]))
  const kept: { index: number; was: number }[] = []
  for (const [index, row] of afterRows.entries()) {
    const published = byId.get(row.id ?? index)
    if (!published) {
      found.rows.push(`${path}.${index}`)
      continue
    }
    kept.push({ index, was: published.index })
    compareFields(rowFields(field, row) ?? [], published.row, row, `${path}.${index}`, found)
  }
  for (const position of movedPositions(kept.map(({ was }) => was))) {
    const { index, was } = kept[position] ?? { index: 0, was: 0 }
    found.movedRows.push({ path: `${path}.${index}`, was: was + 1 })
  }
  if (kept.length < beforeRows.length) {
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
  const found: ChangedFields = { fields: [], moved: [], movedRows: [], rows: [], sections: [] }
  const compare = (
    id: string,
    fields: readonly FieldShape[],
    before: unknown,
    after: unknown,
    path: string,
  ): void => {
    const size = (): number => found.fields.length + found.movedRows.length + found.rows.length
    const count = size()
    compareFields(fields, asObject(before), asObject(after), path, found)
    if (size() > count) {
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
  const before = shownOrder(page, published.order)
  const after = shownOrder(page, current.order)
  const shared = after.filter((id) => before.includes(id))
  for (const position of movedPositions(shared.map((id) => before.indexOf(id)))) {
    const id = shared[position] ?? ''
    found.moved.push({ id, was: before.indexOf(id) + 1 })
  }
  return found
}
