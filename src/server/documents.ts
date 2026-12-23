import type {
  Collection,
  CollectionSlug,
  Payload,
  PayloadRequest,
  SelectIncludeType,
  SelectType,
} from 'payload'
import { createLocalReq } from 'payload'

import type { SectionShape } from '../shared/fields.js'
import {
  contentReferences,
  type DocumentId,
  createReferenceCollector,
  documentOf,
  type Documents,
  listReferences,
  type Reference,
  type References,
  resolveContent,
} from '../shared/references.js'
import type { DocumentContent, SiteDocument } from '../types.js'

const OBJECT_ID = /^[0-9a-f]{24}$/i
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MAX_SERIAL_ID = 2 ** 31 - 1

/**
 * `id` as the collection's id type, or undefined when it cannot be one. A page file is written by
 * hand or against another database, and Postgres and MongoDB fail the whole query on such an id.
 */
const toQueryId = (
  payload: Payload,
  { customIDType }: Pick<Collection, 'customIDType'>,
  id: DocumentId,
): DocumentId | undefined => {
  if ((customIDType ?? payload.db.defaultIDType) === 'number') {
    const number = typeof id === 'string' && id.trim() === '' ? Number.NaN : Number(id)
    const possible = customIDType
      ? Number.isFinite(number)
      : Number.isInteger(number) && number >= 0 && number <= MAX_SERIAL_ID
    return possible ? number : undefined
  }
  const text = String(id)
  if (!customIDType && payload.db.name === 'mongoose') {
    return OBJECT_ID.test(text) ? text : undefined
  }
  if (!customIDType && payload.db.name === 'postgres') {
    return UUID.test(text) ? text : undefined
  }
  return text
}

const isCollectionSlug = (payload: Payload, slug: string): slug is CollectionSlug =>
  Object.hasOwn(payload.collections, slug)

/** Whether `select` names the fields to read, not the ones to leave out; Payload's rule. */
const isIncludeSelect = (select: SelectType): select is SelectIncludeType =>
  Object.values(select).every((entry) =>
    typeof entry === 'object' ? isIncludeSelect(entry) : entry,
  )

/** What Payload itself selects when it populates a document, with the title if it is asked for. */
const populateSelect = (
  { admin, defaultPopulate }: Collection['config'],
  withTitles: boolean,
): Collection['config']['defaultPopulate'] =>
  withTitles &&
  defaultPopulate &&
  admin.useAsTitle &&
  admin.useAsTitle !== 'id' &&
  isIncludeSelect(defaultPopulate)
    ? { ...defaultPopulate, [admin.useAsTitle]: true }
    : defaultPopulate

const readCollection = async (
  { depth, payload, req, withTitles }: ReadOptions,
  slug: string,
  ids: DocumentId[],
): Promise<Record<string, unknown>> => {
  if (!isCollectionSlug(payload, slug)) {
    return {}
  }
  const collection = payload.collections[slug]
  const queryIds = collection ? ids.flatMap((id) => toQueryId(payload, collection, id) ?? []) : []
  if (!collection || queryIds.length === 0) {
    return {}
  }
  const { docs } = await payload.find({
    collection: slug,
    depth,
    disableErrors: true,
    limit: queryIds.length,
    overrideAccess: false,
    pagination: false,
    req,
    select: populateSelect(collection.config, withTitles),
    where: { id: { in: queryIds } },
  })
  return Object.fromEntries(docs.map((document) => [String(document.id), document]))
}

type ReadOptions = { depth: number; payload: Payload; req: PayloadRequest; withTitles: boolean }

type ReadDocumentsArgs = {
  /** Levels populated inside each document; Payload's default, less one, when left out. */
  depth?: number
  /** Null without localization. */
  locale: null | string
  payload: Payload
  references: References
  /** Its user is the reader; without one, only what the public may read is found. */
  req: PayloadRequest
  /** Also reads each document's `admin.useAsTitle`, where `defaultPopulate` leaves it out. */
  withTitles?: boolean
}

/**
 * The referenced documents the reader may see, as Payload populates them: at its default depth,
 * one level less inside each document. With a default depth of 0 Payload does not populate, so
 * each id stands for itself.
 */
const readDocuments = async ({
  depth,
  locale,
  payload,
  references,
  req,
  withTitles = false,
}: ReadDocumentsArgs): Promise<Documents> => {
  if (locale) {
    // `req.locale` is typed to the host's generated locales, which the plugin cannot name.
    Object.assign(req, { locale })
  }
  const { defaultDepth } = payload.config
  const options = { depth: depth ?? defaultDepth - 1, payload, req, withTitles }
  const entries = await Promise.all(
    Object.entries(references).map(async ([collection, ids]) => [
      collection,
      defaultDepth > 0
        ? await readCollection(options, collection, ids)
        : Object.fromEntries(ids.map((id) => [String(id), id])),
    ]),
  )
  return Object.fromEntries(entries)
}

/**
 * The referenced documents as the user of `req` may see them, for the preview, and in `notPublic`
 * those of them a visitor who is not signed in may not see.
 */
export const readPreviewDocuments = async ({
  locale,
  payload,
  references,
  req,
}: Pick<ReadDocumentsArgs, 'locale' | 'payload' | 'references' | 'req'>): Promise<{
  documents: Documents
  notPublic: References
}> => {
  const visitorRequest = await createLocalReq({}, payload)
  const [documents, publicDocuments] = await Promise.all([
    readDocuments({ locale, payload, references, req, withTitles: true }),
    readDocuments({ depth: 0, locale, payload, references, req: visitorRequest }),
  ])
  const notPublic = createReferenceCollector()
  for (const reference of listReferences(references)) {
    if (
      documentOf(documents, reference) !== undefined &&
      documentOf(publicDocuments, reference) === undefined
    ) {
      notPublic.add(reference)
    }
  }
  return { documents, notPublic: notPublic.references }
}

const warnedDocuments = new Set<string>()

const warnMissing = (payload: Payload, { collection, id }: Reference): void => {
  const key = JSON.stringify([collection, String(id)])
  if (warnedDocuments.has(key)) {
    return
  }
  warnedDocuments.add(key)
  payload.logger.warn(
    `[@dsfiguer/payload-git-pages] A section points at document "${id}" of "${collection}", which is deleted or not readable by the visitor, so the site leaves it out. Pick another document in the editor, or check the collection's read access.`,
  )
}

/**
 * `content` with its references replaced by documents. The reader is the user of `headers`, or
 * the public without them.
 */
export const withDocuments = async <Content extends DocumentContent>({
  content,
  headers,
  locale,
  page,
  payload,
  sections,
}: {
  content: Content
  headers: Headers | undefined
  locale: null | string
  page: Pick<SiteDocument, 'sections'>
  payload: Payload
  sections: readonly SectionShape[]
}): Promise<Content> => {
  const references = contentReferences(page, sections, content)
  const wanted = listReferences(references)
  if (wanted.length === 0) {
    // Values that are not references are still emptied, so a component never gets one.
    return resolveContent(page, sections, content, () => null)
  }
  const user = headers ? (await payload.auth({ headers })).user : null
  const req = await createLocalReq(
    {
      req: headers ? { headers } : {},
      ...(user ? { user } : {}),
    },
    payload,
  )
  const documents = await readDocuments({ locale, payload, references, req })
  for (const reference of wanted) {
    if (documentOf(documents, reference) === undefined) {
      warnMissing(payload, reference)
    }
  }
  return resolveContent(page, sections, content, (reference) => documentOf(documents, reference))
}
