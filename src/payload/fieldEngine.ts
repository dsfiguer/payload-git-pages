import type { Field, Payload, PayloadRequest } from 'payload'
import { beforeChangeTraverseFields, beforeValidateTraverseFields, createLocalReq } from 'payload'

import { isGitPagesError } from '../errors.js'
import type { ResolvedOptions } from '../options.js'
import { FIELDS_COLLECTION_SLUG } from '../shared/constants.js'
import { flattenDocument, unknownKeys } from '../shared/content.js'
import {
  dataFields,
  type FieldError,
  type FieldShape,
  type LabelLanguage,
  labelOf,
  rowFields,
} from '../shared/fields.js'
import { checkImages } from '../shared/images.js'
import {
  fallbackChain,
  flattenData,
  keepRemovedLocales,
  localeCodes,
  startGroups,
} from '../shared/locales.js'
import { asObject, isObject, type JsonObject } from '../shared/objects.js'
import { orderToStore } from '../shared/order.js'
import { isReferenceField } from '../shared/references.js'
import { seoFields } from '../shared/seo.js'
import { documentTheme } from '../shared/theme.js'
import { keepUnknownData } from '../shared/unknownData.js'
import { checkValueShape, emptyRowCounts } from '../shared/valueShape.js'
import { gitPagesEn, gitPagesT } from '../translations.js'
import type { SiteDocument, StoredContent, Theme } from '../types.js'

/** The request's language and user, so Payload's messages and hooks see the editor. */
export type RequestContext = Pick<PayloadRequest, 'i18n' | 'user'>

/** One locale of a page or global, as the editor posts it. */
export type PageData = {
  sections: JsonObject
  /** Pages only. */
  seo?: JsonObject
  /** Not a field: the section ids as the editor shows them. */
  order?: string[]
  /** Not a field: the engine never validates it; it is kept when the page has a theme setting. */
  theme?: Theme
}

export type MergeInput = {
  /** What the editor posted, in `locale`. Unknown sections and keys are dropped. */
  data: PageData
  locale: null | string
  page: SiteDocument
  request?: RequestContext
  /** The page as stored, every locale. */
  stored: StoredContent
}

export type MergeResult = { errors: FieldError[]; stored: StoredContent }

export type ValidateInput = {
  /** The page as stored, every locale. */
  content: StoredContent
  /** The editor's locale: only its errors come back by path. */
  locale: null | string
  page: SiteDocument
  request?: RequestContext
}

export type ValidateResult = {
  /** Errors in the editor's locale, by content path. */
  errors: FieldError[]
  /** Names the first error in any locale, for the `invalid` error message. */
  summary: string
}

export type FieldEngine = {
  /**
   * Posted data merged into the stored page by Payload, without required-field validation, as
   * native drafts save. The plugin's value-shape and image checks run first; their errors, and
   * Payload's own, come back in `errors`.
   */
  merge: (input: MergeInput) => Promise<MergeResult>
  /** Payload's validation of the page in every locale, each read as the site will read it; null when valid. */
  validate: (input: ValidateInput) => Promise<null | ValidateResult>
}

const collectionOf = (payload: Payload) => {
  const collection = payload.collections[FIELDS_COLLECTION_SLUG as keyof typeof payload.collections]
  if (!collection) {
    throw new Error(
      `[@dsfiguer/payload-git-pages] The ${FIELDS_COLLECTION_SLUG} collection is missing.`,
    )
  }
  return collection.config
}

/** The sanitized fields of `page`'s group in the schema collection (`sections`, and `seo` on a page). */
const pageFieldsOf = (payload: Payload, page: SiteDocument): Field[] => {
  const group = collectionOf(payload).fields.find(
    (field) => 'name' in field && field.name === page.slug,
  )
  if (!group || !('fields' in group)) {
    throw new Error(
      `[@dsfiguer/payload-git-pages] "${page.slug}" is missing from ${FIELDS_COLLECTION_SLUG}.`,
    )
  }
  return group.fields
}

const clone = (value: object): JsonObject => asObject(JSON.parse(JSON.stringify(value)))

/**
 * `data` after Payload's beforeValidate, with each `hasMany` relationship and upload that was
 * `sent` as null back to null. Payload makes it `[]`, which is a value of its own in a localized
 * field, so the locale would no longer fall back to another one.
 */
const keepUnsetLists = (
  fields: readonly FieldShape[],
  sent: JsonObject,
  data: JsonObject,
): JsonObject => {
  const out: JsonObject = { ...data }
  for (const field of dataFields(fields)) {
    const sentValue = sent[field.name]
    const value = data[field.name]
    if (isReferenceField(field)) {
      if (field.hasMany && sentValue === null) {
        out[field.name] = null
      }
    } else if (field.type === 'group' && isObject(value)) {
      out[field.name] = keepUnsetLists(field.fields ?? [], asObject(sentValue), value)
    } else if (
      (field.type === 'array' || field.type === 'blocks') &&
      Array.isArray(value) &&
      Array.isArray(sentValue)
    ) {
      const sentRows: unknown[] = sentValue
      out[field.name] = value.map((row: unknown, index) => {
        const rowData = asObject(row)
        const childFields = rowFields(field, rowData)
        return childFields ? keepUnsetLists(childFields, asObject(sentRows[index]), rowData) : row
      })
    }
  }
  return out
}

const withoutPagePrefix = (errors: FieldError[], page: SiteDocument): FieldError[] => {
  const prefix = `${page.slug}.`
  return errors.map(({ message, path }) => ({
    message,
    path: path.startsWith(prefix) ? path.slice(prefix.length) : path,
  }))
}

/**
 * Runs Payload's beforeValidate and beforeChange field traversal on one locale's page data, the
 * way Payload does for a document update. These exports are not documented as public API and
 * their argument objects are internal, hence the casts; the compat matrix fails if a release
 * changes them.
 */
const traverse = async (
  payload: Payload,
  page: SiteDocument,
  stored: StoredContent,
  incoming: PageData,
  locale: null | string,
  skipValidation: boolean,
  request: RequestContext | undefined,
): Promise<{ data: JsonObject; errors: FieldError[] }> => {
  const fields = pageFieldsOf(payload, page)
  const { localization } = payload.config
  const req: PayloadRequest = await createLocalReq(
    {
      locale: locale ?? undefined,
      req: request?.i18n ? { i18n: request.i18n } : {},
      user: request?.user ?? undefined,
    },
    payload,
  )
  // The stored page in this locale, as the editor's form shows it.
  const doc = flattenData(
    fields,
    clone(stored),
    localization && locale ? { locale, localization, ownValues: true } : null,
  )
  const inherits = locale !== null && fallbackChain(localization, locale).length > 1
  const sent = inherits ? startGroups(fields, doc, asObject(incoming)) : asObject(incoming)
  const validated = clone(sent)
  const common = {
    collection: collectionOf(payload),
    context: {},
    fields,
    global: null,
    operation: 'update' as const,
    overrideAccess: true,
    parentIndexPath: '',
    parentIsLocalized: false,
    parentPath: page.slug,
    parentSchemaPath: `${FIELDS_COLLECTION_SLUG}.${page.slug}`,
    req,
  }
  await beforeValidateTraverseFields({
    ...common,
    data: validated,
    doc,
    siblingData: validated,
    siblingDoc: doc,
  })
  const data = keepUnsetLists(fields, sent, validated)
  const errors: FieldError[] = []
  const mergeLocaleActions: (() => Promise<void> | void)[] = []
  const withLocales = clone(stored)
  try {
    await beforeChangeTraverseFields({
      ...common,
      data,
      doc,
      docWithLocales: withLocales,
      errors,
      fieldLabelPath: '',
      mergeLocaleActions,
      siblingData: data,
      siblingDoc: doc,
      siblingDocWithLocales: withLocales,
      skipValidation,
    })
  } catch (error) {
    // The link field's hook refuses a URL by throwing.
    if (!isGitPagesError(error) || error.code !== 'invalid') {
      throw error
    }
    errors.push(...error.fieldErrors)
  }
  if (errors.length === 0) {
    for (const action of mergeLocaleActions) {
      await action()
    }
  }
  return { data, errors: withoutPagePrefix(errors, page) }
}

/** The label of the field at a content path (`items.0.title`), for messages. */
const fieldLabel = (
  fields: readonly FieldShape[],
  segments: string[],
  language: LabelLanguage | undefined,
): string => {
  let current = fields
  let label = ''
  for (const segment of segments) {
    if (/^\d+$/.test(segment)) {
      continue
    }
    const field = dataFields(current).find(({ name }) => name === segment)
    if (!field) {
      break
    }
    label = labelOf(field, language)
    current = field.blocks ? field.blocks.flatMap((block) => block.fields) : (field.fields ?? [])
  }
  return label
}

const pickFields = (data: JsonObject, fields: readonly FieldShape[]): JsonObject => {
  const names = new Set(dataFields(fields).map(({ name }) => name))
  return Object.fromEntries(Object.entries(data).filter(([key]) => names.has(key)))
}

const localeLabelOf = (
  localization: Payload['config']['localization'],
  locale: null | string,
): null | string => {
  if (!localization || !locale) {
    return locale
  }
  const entry = (localization.locales as ({ code: string; label?: unknown } | string)[]).find(
    (candidate) => (typeof candidate === 'string' ? candidate : candidate.code) === locale,
  )
  return typeof entry === 'object' && typeof entry.label === 'string' ? entry.label : locale
}

/**
 * The validation and merge of page content with Payload's field engine. Built once at init
 * (`payload` is not available before) and passed to the commands. The one place that depends on
 * Payload internals.
 */
export const createFieldEngine = (payload: Payload, options: ResolvedOptions): FieldEngine => {
  const mediaPrefix = `${options.media.publicPath}/`

  const merge = async ({
    data,
    locale,
    page,
    request,
    stored,
  }: MergeInput): Promise<MergeResult> => {
    const errors: FieldError[] = []
    const sections: JsonObject = {}
    for (const { id, type } of page.sections) {
      const definition = options.sections.find(({ slug }) => slug === type)
      const posted: unknown = data.sections[id]
      if (!definition || posted === undefined) {
        continue
      }
      if (!isObject(posted)) {
        errors.push({ message: 'Must be a group.', path: `sections.${id}` })
        continue
      }
      const known = pickFields(posted, definition.fields)
      const path = `sections.${id}`
      const shapeErrors = checkValueShape(definition.fields, known, path)
      errors.push(...shapeErrors)
      sections[id] = shapeErrors.length
        ? known
        : checkImages(
            definition.fields,
            emptyRowCounts(definition.fields, known),
            path,
            mediaPrefix,
            errors,
          )
    }
    const hasSeo = page.kind === 'page'
    let seo: JsonObject | undefined
    if (hasSeo) {
      const knownSeo = pickFields(asObject(data.seo), seoFields)
      const seoShapeErrors = checkValueShape(seoFields, knownSeo, 'seo')
      errors.push(...seoShapeErrors)
      seo = seoShapeErrors.length
        ? knownSeo
        : checkImages(seoFields, emptyRowCounts(seoFields, knownSeo), 'seo', mediaPrefix, errors)
    }
    if (errors.length > 0) {
      return { errors, stored }
    }

    const merged = await traverse(
      payload,
      page,
      stored,
      { sections, ...(seo ? { seo } : {}) },
      locale,
      true,
      request,
    )
    if (merged.errors.length > 0) {
      return { errors: merged.errors, stored }
    }
    const result: StoredContent = {
      ...unknownKeys(page.kind, stored),
      sections: { ...stored.sections },
    }
    const mergedSections = asObject(merged.data.sections)
    const { localization } = payload.config
    for (const { id, type } of page.sections) {
      const definition = options.sections.find(({ slug }) => slug === type)
      if (definition && id in sections) {
        const before = asObject(stored.sections[id])
        result.sections[id] = {
          ...before,
          ...keepUnknownData(
            definition.fields,
            before,
            keepRemovedLocales(
              definition.fields,
              before,
              asObject(mergedSections[id]),
              localization,
            ),
            localization,
          ),
        }
      }
    }
    if (hasSeo) {
      result.seo = {
        ...stored.seo,
        ...keepRemovedLocales(
          seoFields,
          asObject(stored.seo),
          pickFields(asObject(merged.data.seo), seoFields),
          localization,
        ),
      }
    }
    const order = orderToStore(page, data.order, stored.order)
    if (order) {
      result.order = order
    }
    const setting = documentTheme(page, options.theme)
    // Posting the value the page already shows stores nothing, so an untouched switch makes no draft.
    const theme =
      setting && data.theme !== undefined && data.theme !== (stored.theme ?? setting.defaultValue)
        ? data.theme
        : stored.theme
    if (theme) {
      result.theme = theme
    }
    return { errors: [], stored: result }
  }

  const validate = async ({
    content,
    locale,
    page,
    request,
  }: ValidateInput): Promise<null | ValidateResult> => {
    const { localization } = payload.config
    const codes = localeCodes(localization)
    const found: { error: FieldError; locale: null | string }[] = []
    for (const code of codes.length > 0 ? codes : [null]) {
      const flat = flattenDocument(
        page,
        options.sections,
        content,
        code && localization ? { keepNullRows: true, locale: code, localization } : undefined,
      )
      const definitionOf = (id: string) =>
        options.sections.find(
          ({ slug }) => slug === page.sections.find((section) => section.id === id)?.type,
        )
      const prechecks: FieldError[] = []
      const normalized: PageData = { sections: {} }
      for (const [id, data] of Object.entries(flat.sections)) {
        const definition = definitionOf(id)
        const path = `sections.${id}`
        if (!definition) {
          normalized.sections[id] = data
          continue
        }
        const shapeErrors = checkValueShape(definition.fields, data, path)
        prechecks.push(...shapeErrors)
        normalized.sections[id] = emptyRowCounts(definition.fields, data)
        if (shapeErrors.length === 0) {
          checkImages(definition.fields, normalized.sections[id], path, mediaPrefix, prechecks)
        }
      }
      if ('seo' in flat) {
        const seoShapeErrors = checkValueShape(seoFields, flat.seo, 'seo')
        prechecks.push(...seoShapeErrors)
        normalized.seo = emptyRowCounts(seoFields, flat.seo)
        if (seoShapeErrors.length === 0) {
          checkImages(seoFields, normalized.seo, 'seo', mediaPrefix, prechecks)
        }
      }
      const errors =
        prechecks.length > 0
          ? prechecks
          : (await traverse(payload, page, { sections: {} }, normalized, code, false, request))
              .errors
      found.push(...errors.map((error) => ({ error, locale: code })))
    }
    const first = found[0]
    if (!first) {
      return null
    }
    const [root, id, ...rest] = first.error.path.split('.')
    const definition =
      root === 'sections'
        ? options.sections.find(
            ({ slug }) => slug === page.sections.find((section) => section.id === id)?.type,
          )
        : undefined
    const where =
      root === 'seo'
        ? request
          ? gitPagesT(request.i18n.t)('seo')
          : gitPagesEn.seo
        : (definition?.label ?? id)
    const field =
      root === 'seo'
        ? fieldLabel(seoFields, [id ?? '', ...rest], request?.i18n)
        : fieldLabel(definition?.fields ?? [], rest, request?.i18n)
    const localeLabel = localeLabelOf(localization, first.locale)
    return {
      errors: found.filter((entry) => entry.locale === locale).map((entry) => entry.error),
      summary: `${page.label}${localeLabel ? ` (${localeLabel})` : ''}: ${where} → ${field}: ${first.error.message}`,
    }
  }

  return { merge, validate }
}
