import type { DocumentContent, SiteDocument } from '../types.js'
import { type DataField, dataFields, type FieldShape, type SectionShape } from './fields.js'
import { mapNested } from './locales.js'
import { asObject, isObject, type JsonObject } from './objects.js'

/** The most ids one request to the documents endpoint may ask for. */
export const MAX_REFERENCES_PER_REQUEST = 200

export type DocumentId = number | string

/** What a `relationship` or `upload` value points at. */
export type Reference = { collection: string; id: DocumentId }

/** Ids by collection slug, each id once. */
export type References = Record<string, DocumentId[]>

/** Documents by collection slug, then by id. */
export type Documents = Record<string, Record<string, unknown>>

export const isReferenceField = (field: FieldShape): boolean =>
  field.type === 'relationship' || field.type === 'upload'

export const isDocumentId = (value: unknown): value is DocumentId =>
  (typeof value === 'string' && value !== '') ||
  (typeof value === 'number' && Number.isFinite(value))

/**
 * One stored value of a `relationship` or `upload` field: an id, or `{ relationTo, value }` when
 * the field points at several collections. Null for anything else.
 */
export const readReference = (field: FieldShape, value: unknown): null | Reference => {
  const { relationTo } = field
  if (typeof relationTo === 'string') {
    return isDocumentId(value) ? { collection: relationTo, id: value } : null
  }
  if (!isObject(value) || typeof value.relationTo !== 'string' || !isDocumentId(value.value)) {
    return null
  }
  return relationTo?.includes(value.relationTo)
    ? { collection: value.relationTo, id: value.value }
    : null
}

/** A reference's document; null or undefined when there is none. */
export type ResolveReference = (reference: Reference) => unknown

const resolveOne = (field: DataField, value: unknown, resolve: ResolveReference): unknown => {
  const reference = readReference(field, value)
  if (field.maxDepth === 0) {
    // Payload does not populate such a field: its value stays as stored.
    return reference ? value : null
  }
  const document = reference ? (resolve(reference) ?? null) : null
  return document === null || typeof field.relationTo === 'string'
    ? document
    : { relationTo: reference?.collection, value: document }
}

const resolveValue = (field: DataField, value: unknown, resolve: ResolveReference): unknown => {
  if (value === null || value === undefined) {
    return field.hasMany ? [] : value
  }
  if (!field.hasMany) {
    return resolveOne(field, value, resolve)
  }
  // One value where the field takes a list: `hasMany` was turned on after it was saved.
  const entries: unknown[] = Array.isArray(value) ? value : [value]
  return entries
    .map((entry) => resolveOne(field, entry, resolve))
    .filter((document) => document !== null)
}

/**
 * One locale's `data` with each reference replaced by what `resolve` returns for it: null when
 * that is nothing, dropped from a `hasMany` list. A polymorphic reference keeps its
 * `{ relationTo, value }` shape, and a field with `maxDepth: 0` its ids. A `hasMany` field without
 * a value gets `[]`. Walks groups, rows and blocks; `data` is not changed.
 */
export const resolveReferences = (
  fields: readonly FieldShape[],
  data: JsonObject,
  resolve: ResolveReference,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    if (field.name in data) {
      out[field.name] = isReferenceField(field)
        ? resolveValue(field, data[field.name], resolve)
        : mapNested(field, data[field.name], (childFields, childData) =>
            resolveReferences(childFields, childData, resolve),
          )
    }
  }
  return out
}

/** `resolveReferences` on every section of a page's or global's content, in one locale. */
export const resolveContent = <Content extends DocumentContent>(
  page: Pick<SiteDocument, 'sections'>,
  sections: readonly SectionShape[],
  content: Content,
  resolve: ResolveReference,
): Content => {
  const resolved = { ...content.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find(({ slug }) => slug === type)
    if (definition) {
      resolved[id] = resolveReferences(definition.fields, asObject(content.sections[id]), resolve)
    }
  }
  return { ...content, sections: resolved }
}

export type ReferenceCollector = { add: (reference: Reference) => void; references: References }

/** Gathers references by collection, each once. */
export const createReferenceCollector = (): ReferenceCollector => {
  const references: References = {}
  return {
    add: ({ collection, id }) => {
      if (!hasReference(references, { collection, id })) {
        ;(references[collection] ??= []).push(id)
      }
    },
    references,
  }
}

/** Every document to put in a page's or global's content, in one locale. */
export const contentReferences = (
  page: Pick<SiteDocument, 'sections'>,
  sections: readonly SectionShape[],
  content: DocumentContent,
): References => {
  const { add, references } = createReferenceCollector()
  resolveContent(page, sections, content, add)
  return references
}

export const listReferences = (references: References): Reference[] =>
  Object.entries(references).flatMap(([collection, ids]) => ids.map((id) => ({ collection, id })))

export const documentOf = (documents: Documents, { collection, id }: Reference): unknown => {
  const byId = documents[collection] ?? {}
  // An id is content, so it may be the name of something every object inherits.
  return Object.hasOwn(byId, String(id)) ? byId[String(id)] : undefined
}

export const hasReference = (references: References, { collection, id }: Reference): boolean =>
  references[collection]?.some((known) => String(known) === String(id)) ?? false

/** The collections the fields can point at, at any level. */
export const referencedCollections = (fields: readonly FieldShape[]): string[] =>
  dataFields(fields).flatMap((field) => [
    ...(isReferenceField(field) ? [field.relationTo ?? []].flat() : []),
    ...referencedCollections(field.fields ?? []),
    ...(field.blocks ?? []).flatMap((block) => referencedCollections(block.fields)),
  ])
