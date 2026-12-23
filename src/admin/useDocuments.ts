'use client'

import { useConfig, useDocumentEvents, useLocale } from '@payloadcms/ui'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { DocumentTitle } from '../shared/diff.js'
import type { SectionShape } from '../shared/fields.js'
import { asObject } from '../shared/objects.js'
import {
  contentReferences,
  createReferenceCollector,
  documentOf,
  type Documents,
  hasReference,
  listReferences,
  MAX_REFERENCES_PER_REQUEST,
  type Reference,
  type References,
  resolveContent,
  type ResolveReference,
} from '../shared/references.js'
import type { DocumentContent, SiteDocument } from '../types.js'
import { postJson, useApiUrls } from './api.js'
import { useLocalization } from './clientSections.js'

/** How long a request may take before it counts as failed. */
const REQUEST_TIMEOUT_MS = 15_000

/**
 * How long the preview waits for its first documents. The site answers the first content it gets,
 * and the editor waits 5 s for that answer.
 */
const FIRST_DOCUMENTS_WAIT_MS = 2500

/** A loaded document, null when there is none, and the round of loading it came with. */
type LoadedDocument = { document: unknown; notPublic: boolean; round: number }

/** What the documents endpoint answers. */
type DocumentsAnswer = { documents: Documents; notPublic: References }

export type LoadedDocuments = {
  /** Whether this user may read the document and a visitor who is not signed in may not. */
  isNotPublic: (reference: Reference) => boolean
  /** Every reference has a document, or is known to have none. */
  ready: boolean
  resolve: ResolveReference
}

const batchesOf = (references: readonly Reference[]): Reference[][] =>
  Array.from({ length: Math.ceil(references.length / MAX_REFERENCES_PER_REQUEST) }, (_, index) =>
    references.slice(index * MAX_REFERENCES_PER_REQUEST, (index + 1) * MAX_REFERENCES_PER_REQUEST),
  )

/** What the endpoint answers for `batch`; null when the request fails. */
const fetchDocuments = async (
  url: string,
  locale: null | string,
  batch: readonly Reference[],
): Promise<DocumentsAnswer | null> => {
  const { add, references } = createReferenceCollector()
  batch.forEach(add)
  try {
    const result = await postJson<DocumentsAnswer>(
      url,
      { locale, references },
      { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    )
    return result.ok ? result.data : null
  } catch {
    return null
  }
}

/**
 * The documents `references` point at, as the signed-in user may read them in the admin's locale.
 * Each is requested once and kept, and requested again after a document is saved in a drawer: the
 * old one stays until the new one is here. A failed request shows as "no document" and is repeated
 * when `references` is a new object, so it should be one only when the content changed.
 */
export const useDocuments = (references: References): LoadedDocuments => {
  const url = useApiUrls().documents()
  const localization = useLocalization()
  const localeCode = useLocale()?.code
  const locale = localization && localeCode ? localeCode : null
  const { mostRecentUpdate } = useDocumentEvents()
  // A saved document may also be inside another one, so a new round loads all of them again.
  const [{ round, update }, setRound] = useState({ round: 0, update: mostRecentUpdate })
  if (update !== mostRecentUpdate) {
    setRound({ round: round + 1, update: mostRecentUpdate })
  }
  const [loaded, setLoaded] = useState<ReadonlyMap<string, LoadedDocument>>(() => new Map())
  /** The round each document was last requested in; none after a failed request. */
  const requested = useRef(new Map<string, number>())
  const keyOf = useCallback(
    ({ collection, id }: Reference): string => JSON.stringify([locale, collection, String(id)]),
    [locale],
  )

  useEffect(() => {
    const missing = listReferences(references).filter(
      (reference) => requested.current.get(keyOf(reference)) !== round,
    )
    for (const batch of batchesOf(missing)) {
      for (const reference of batch) {
        requested.current.set(keyOf(reference), round)
      }
      void fetchDocuments(url, locale, batch).then((answer) => {
        if (!answer) {
          for (const reference of batch) {
            if (requested.current.get(keyOf(reference)) === round) {
              requested.current.delete(keyOf(reference))
            }
          }
        }
        setLoaded((known) => {
          const next = new Map(known)
          for (const reference of batch) {
            const key = keyOf(reference)
            const previous = known.get(key)
            if (!previous || previous.round <= round) {
              next.set(
                key,
                answer
                  ? {
                      document: documentOf(answer.documents, reference) ?? null,
                      notPublic: hasReference(answer.notPublic, reference),
                      round,
                    }
                  : { document: null, notPublic: false, ...previous, round },
              )
            }
          }
          return next
        })
      })
    }
  }, [keyOf, locale, references, round, url])

  const resolve = useCallback<ResolveReference>(
    (reference) => loaded.get(keyOf(reference))?.document ?? null,
    [keyOf, loaded],
  )
  const isNotPublic = useCallback(
    (reference: Reference): boolean => loaded.get(keyOf(reference))?.notPublic ?? false,
    [keyOf, loaded],
  )
  const ready = listReferences(references).every((reference) => loaded.has(keyOf(reference)))
  return { isNotPublic, ready, resolve }
}

/** A document's title by its collection's `admin.useAsTitle`; undefined when it has none. */
export const useDocumentTitle = (resolve: ResolveReference): DocumentTitle => {
  const { getEntityConfig } = useConfig()
  return useCallback(
    (reference) => {
      const titleField = getEntityConfig({ collectionSlug: reference.collection })?.admin.useAsTitle
      const title = titleField ? asObject(resolve(reference))[titleField] : undefined
      return (typeof title === 'string' && title !== '') || typeof title === 'number'
        ? String(title)
        : undefined
    },
    [getEntityConfig, resolve],
  )
}

/**
 * The titles, else ids, of the documents `content` points at that visitors may not see. `content`
 * is the form's, one locale.
 */
export const useNotPublicTitles = (
  page: Pick<SiteDocument, 'sections'>,
  sectionShapes: readonly SectionShape[],
  content: DocumentContent,
  { isNotPublic, resolve }: LoadedDocuments,
): string[] => {
  const documentTitle = useDocumentTitle(resolve)
  return listReferences(contentReferences(page, sectionShapes, content))
    .filter(isNotPublic)
    .map((reference) => documentTitle(reference) ?? String(reference.id))
}

/**
 * `content` with its references replaced by documents, for the preview. Null while the first
 * documents load, then without them if they take too long; while later ones load, the last
 * complete content.
 */
export const useContentWithDocuments = (
  page: SiteDocument,
  sectionShapes: readonly SectionShape[],
  content: DocumentContent,
): { content: DocumentContent | null; documents: LoadedDocuments } => {
  const references = useMemo(
    () => contentReferences(page, sectionShapes, content),
    [content, page, sectionShapes],
  )
  const documents = useDocuments(references)
  const { ready, resolve } = documents
  const current = useMemo(
    () => resolveContent(page, sectionShapes, content, resolve),
    [content, page, resolve, sectionShapes],
  )
  const complete = ready ? current : null
  const [lastComplete, setLastComplete] = useState(complete)
  if (complete && complete !== lastComplete) {
    setLastComplete(complete)
  }
  const [waitedEnough, setWaitedEnough] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setWaitedEnough(true), FIRST_DOCUMENTS_WAIT_MS)
    return () => clearTimeout(timer)
  }, [])
  return { content: complete ?? lastComplete ?? (waitedEnough ? current : null), documents }
}
