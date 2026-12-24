import type { PayloadRequest } from 'payload'

import { GitPagesError } from '../errors.js'
import type { SaveInput } from '../pages/commands.js'
import { localeCodes } from '../shared/locales.js'
import { asObject, isObject, type JsonObject } from '../shared/objects.js'
import { isOrder } from '../shared/order.js'
import {
  createReferenceCollector,
  isDocumentId,
  MAX_REFERENCES_PER_REQUEST,
  type References,
} from '../shared/references.js'
import { isTheme } from '../shared/theme.js'
import type { DocumentKind } from '../types.js'

/** The largest JSON body accepted; page content is far smaller. */
export const JSON_BODY_LIMIT: number = 5 * 1024 * 1024

/** 40 digits, or 64 in a repository with SHA-256 object names. */
const COMMIT_SHA: RegExp = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/

/** Whether `value` is a full commit sha, as `GET .../versions` returns them. */
export const isCommitSha = (value: unknown): value is string =>
  typeof value === 'string' && COMMIT_SHA.test(value)

const contentTypeOf = (req: PayloadRequest): string =>
  (req.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''

/**
 * Whether the body is declared as a file the admin uploads: `image/*`, or
 * `application/octet-stream` for a file whose type the browser does not know. Another site can
 * post neither with the editor's cookie unless CORS allows it.
 */
export const hasUploadContentType = (req: PayloadRequest): boolean => {
  const contentType = contentTypeOf(req)
  return contentType.startsWith('image/') || contentType === 'application/octet-stream'
}

const badRequest = (): GitPagesError => new GitPagesError('bad-request')

/** A locale code; the default locale when `requested` is null; null without localization. */
const localeOf = (req: PayloadRequest, requested: unknown): null | string => {
  const { localization } = req.payload.config
  const codes = localeCodes(localization)
  if (!localization || codes.length === 0) {
    return null
  }
  if (requested === null) {
    return localization.defaultLocale
  }
  if (typeof requested !== 'string' || !codes.includes(requested)) {
    throw badRequest()
  }
  return requested
}

/** `?locale=`, read as `localeOf` does. */
export const parseLocale = (req: PayloadRequest): null | string =>
  localeOf(req, req.searchParams.get('locale'))

/** `locale` in a JSON body, read as `localeOf` does. */
export const parseBodyLocale = (req: PayloadRequest, body: JsonObject): null | string =>
  localeOf(req, body.locale ?? null)

/** `references`: lists of ids by collection slug, only of `collections`, with a cap on the ids. */
export const parseReferences = (body: JsonObject, collections: readonly string[]): References => {
  if (!isObject(body.references)) {
    throw badRequest()
  }
  const { add, references } = createReferenceCollector()
  let count = 0
  for (const [collection, ids] of Object.entries(body.references)) {
    if (!collections.includes(collection) || !Array.isArray(ids)) {
      throw badRequest()
    }
    count += ids.length
    if (count > MAX_REFERENCES_PER_REQUEST) {
      throw badRequest()
    }
    for (const id of ids as unknown[]) {
      if (!isDocumentId(id)) {
        throw badRequest()
      }
      add({ collection, id })
    }
  }
  return references
}

/** The request body, or null once it is longer than `maxBytes` (the rest is not read). */
export const readBody = async (
  req: PayloadRequest,
  maxBytes: number,
): Promise<null | Uint8Array> => {
  if (Number(req.headers.get('content-length')) > maxBytes) {
    return null
  }
  const reader = req.body?.getReader()
  if (!reader) {
    return new Uint8Array()
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const next = await reader.read()
    if (next.done) {
      break
    }
    size += next.value.length
    if (size > maxBytes) {
      await reader.cancel()
      return null
    }
    chunks.push(next.value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.length
  }
  return body
}

/**
 * The JSON object in the request body; `bad-request` for anything else or a body over the cap.
 * The body must be declared as JSON, which another site cannot send unless CORS allows it.
 */
export const readJsonBody = async (req: PayloadRequest): Promise<JsonObject> => {
  if (contentTypeOf(req) !== 'application/json') {
    throw badRequest()
  }
  const bytes = await readBody(req, JSON_BODY_LIMIT)
  if (!bytes) {
    throw badRequest()
  }
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    throw badRequest()
  }
  if (!isObject(body)) {
    throw badRequest()
  }
  return body
}

const isShaOrNull = (value: unknown): value is null | string =>
  value === null || typeof value === 'string'

/** `expectedDraftSha`: a sha, or null for "no draft when I loaded"; a missing key counts as null. */
export const parseExpectedDraftSha = (body: JsonObject): null | string => {
  const sha = body.expectedDraftSha ?? null
  if (!isShaOrNull(sha)) {
    throw badRequest()
  }
  return sha
}

export const parseNote = (body: JsonObject): string => {
  if (body.note !== undefined && typeof body.note !== 'string') {
    throw badRequest()
  }
  return body.note ?? ''
}

export const parsePublishAt = (body: JsonObject): string => {
  if (typeof body.publishAt !== 'string') {
    throw badRequest()
  }
  return body.publishAt
}

/**
 * The page data, shas and locale of a draft, publish or schedule body. `order` is optional. A page's data has `seo`
 * and may have `theme`; a global's has neither, and they are ignored if sent.
 */
export const parseSaveInput = (
  req: PayloadRequest,
  body: JsonObject,
  kind: DocumentKind,
): SaveInput => {
  const codes = localeCodes(req.payload.config.localization)
  const { data, expectedSha, from, locale = null } = body
  const localeValid =
    codes.length > 0 ? typeof locale === 'string' && codes.includes(locale) : locale === null
  if (
    !isObject(data) ||
    !isObject(data.sections) ||
    !(data.order === undefined || isOrder(data.order)) ||
    (kind === 'page' &&
      (!isObject(data.seo) || !(data.theme === undefined || isTheme(data.theme)))) ||
    !isShaOrNull(expectedSha) ||
    !localeValid ||
    (from !== undefined && !isCommitSha(from))
  ) {
    throw badRequest()
  }
  return {
    data: {
      ...(isOrder(data.order) ? { order: data.order } : {}),
      sections: asObject(data.sections),
      ...(kind === 'page' ? { seo: asObject(data.seo) } : {}),
      ...(kind === 'page' && isTheme(data.theme) ? { theme: data.theme } : {}),
    },
    expectedDraftSha: parseExpectedDraftSha(body),
    expectedSha,
    ...(from === undefined ? {} : { from }),
    locale: typeof locale === 'string' ? locale : null,
  }
}
