import type {
  DocumentContent,
  DocumentKind,
  GlobalContent,
  GlobalDefinition,
  Localization,
  PageContent,
  PageDefinition,
  SiteDocument,
  StoredContent,
} from '../types.js'
import type { SectionShape } from './fields.js'
import { parseJsonBytes, stableStringify } from './json.js'
import { convertLocalized, flattenData, type LocaleOptions } from './locales.js'
import { asObject, isObject, type JsonObject, objectEntries } from './objects.js'
import { readOneLanguage } from './oneLanguage.js'
import { isOrder, shownOrder } from './order.js'
import { seoFields, toSeo } from './seo.js'
import { withoutUnknownRows } from './unknownData.js'

// A page's `theme` was stored by earlier versions: known, so it is dropped rather than reported.
const KNOWN_KEYS: Record<DocumentKind, readonly string[]> = {
  global: ['order', 'sections'],
  page: ['order', 'sections', 'seo', 'theme'],
}

/** What a page or global file holds beside its content, such as a hand-written `$schema`. */
export const unknownKeys = (kind: DocumentKind, content: object): JsonObject =>
  Object.fromEntries(Object.entries(content).filter(([key]) => !KNOWN_KEYS[kind].includes(key)))

/** The content in a page or global file; undefined when it is not JSON or cannot be a page. */
export const parseContentBytes = (bytes: Uint8Array): JsonObject | undefined => {
  const raw = parseJsonBytes(bytes)
  return isObject(raw) && (raw.sections === undefined || isObject(raw.sections)) ? raw : undefined
}

/**
 * Stored content in its stored shape: every stored section that is an object is kept, every
 * defined section is an object, and values of fields whose `localized` changed are converted.
 * A stored `order` and unknown keys are kept. A global has no `seo`. No defaults are filled in;
 * `flattenPage` does that for one
 * locale. With `localization` false, values stored by language are read in one (see
 * `readOneLanguage`), `preferredLanguage` if given; undefined leaves them.
 */
export const normalizePage = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  raw: unknown,
  localization: Localization | undefined,
  preferredLanguage?: string,
): StoredContent => {
  const root = asObject(raw)
  const stored = asObject(root.sections)
  const defined = page.sections.flatMap(({ id, type }) => {
    const definition = sections.find(({ slug }) => slug === type)
    return definition ? [{ id, data: asObject(stored[id]), fields: definition.fields }] : []
  })
  const seoPart = { data: page.kind === 'page' ? asObject(root.seo) : {}, fields: seoFields }
  const parts = [seoPart, ...defined]
  const [seo = {}, ...sectionData] = (
    localization === false
      ? readOneLanguage(parts, preferredLanguage)
      : parts.map(({ data }) => data)
  ).map((data, index) => convertLocalized(parts[index]?.fields ?? [], data, localization ?? false))
  const out = {
    ...objectEntries(stored),
    ...Object.fromEntries(defined.map(({ id }, index) => [id, sectionData[index] ?? {}])),
  }
  const order = isOrder(root.order) ? { order: root.order } : {}
  if (page.kind === 'global') {
    return { ...unknownKeys(page.kind, root), ...order, sections: out }
  }
  return {
    ...unknownKeys(page.kind, root),
    ...order,
    sections: out,
    seo,
  }
}

export const serializeContent = (content: StoredContent): string => stableStringify(content)

/** Null without localization: `normalizePage` has read the one language already. */
const withLocales = (options: LocaleOptions | false | undefined): LocaleOptions | null =>
  options && options.localization ? options : null

const flattenSections = (
  page: Pick<SiteDocument, 'sections'>,
  sections: readonly SectionShape[],
  stored: StoredContent,
  options: LocaleOptions | false | undefined,
): PageContent['sections'] => {
  const out: PageContent['sections'] = { ...stored.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find((section) => section.slug === type)
    if (definition) {
      out[id] = flattenData(definition.fields, asObject(stored.sections[id]), withLocales(options))
    }
  }
  return out
}

/**
 * One locale of a page; `raw` is the page's JSON file. With `options`, localized values are read
 * in `options.locale` with Payload's fallback rule; without, values are returned as stored. `false`
 * is a site without localization: values stored by language are read in one.
 * Missing fields get their `defaultValue` or an empty value.
 */
export const flattenPage = (
  page: PageDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions | false,
): PageContent => {
  const stored = normalizePage(
    { ...page, kind: 'page' },
    sections,
    raw,
    options ? options.localization : options,
    options ? options.locale : undefined,
  )
  return {
    order: shownOrder(page, stored.order),
    sections: flattenSections(page, sections, stored, options),
    seo: toSeo(flattenData(seoFields, asObject(stored.seo), withLocales(options))),
  }
}

/** One locale of a global, read as `flattenPage` reads a page. */
export const flattenGlobal = (
  global: GlobalDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions | false,
): GlobalContent => {
  const stored = normalizePage(
    { ...global, kind: 'global' },
    sections,
    raw,
    options ? options.localization : options,
    options ? options.locale : undefined,
  )
  return {
    order: shownOrder(global, stored.order),
    sections: flattenSections(global, sections, stored, options),
  }
}

/** `flattenPage` or `flattenGlobal`, by the document's kind. */
export const flattenDocument = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions | false,
): DocumentContent =>
  page.kind === 'global'
    ? flattenGlobal(page, sections, raw, options)
    : flattenPage(page, sections, raw, options)

/**
 * `flattenDocument` as the editor's form takes it: without block rows of a type the code no
 * longer has, which Payload's form state refuses. A save keeps them in the file.
 */
export const flattenForEditor = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions | false,
): DocumentContent => {
  const content = flattenDocument(page, sections, raw, options)
  const out = { ...content.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find(({ slug }) => slug === type)
    if (definition) {
      out[id] = withoutUnknownRows(definition.fields, asObject(out[id]))
    }
  }
  return { ...content, sections: out }
}
