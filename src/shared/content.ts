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
import { isOrder, shownOrder } from './order.js'
import { seoFields, toSeo } from './seo.js'
import { isTheme, type ResolvedTheme } from './theme.js'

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
 * A stored `theme` that is a theme is always kept, even where the page has no theme setting, so
 * turning the setting off and on again loses nothing; so are a stored `order` and unknown keys. A global has no `seo` and no `theme`. No
 * defaults are filled in; `flattenPage` does that for one locale.
 */
export const normalizePage = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  raw: unknown,
  localization: Localization = false,
): StoredContent => {
  const root = asObject(raw)
  const stored = asObject(root.sections)
  const out = objectEntries(stored)
  for (const { id, type } of page.sections) {
    const definition = sections.find((section) => section.slug === type)
    if (definition) {
      out[id] = convertLocalized(definition.fields, asObject(stored[id]), localization)
    }
  }
  const order = isOrder(root.order) ? { order: root.order } : {}
  if (page.kind === 'global') {
    return { ...unknownKeys(page.kind, root), ...order, sections: out }
  }
  return {
    ...unknownKeys(page.kind, root),
    ...order,
    sections: out,
    seo: convertLocalized(seoFields, asObject(root.seo), localization),
    ...(isTheme(root.theme) ? { theme: root.theme } : {}),
  }
}

export const serializeContent = (content: StoredContent): string => stableStringify(content)

const flattenSections = (
  page: Pick<SiteDocument, 'sections'>,
  sections: readonly SectionShape[],
  stored: StoredContent,
  options: LocaleOptions | undefined,
): PageContent['sections'] => {
  const out: PageContent['sections'] = { ...stored.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find((section) => section.slug === type)
    if (definition) {
      out[id] = flattenData(definition.fields, asObject(stored.sections[id]), options ?? null)
    }
  }
  return out
}

/**
 * One locale of a page; `raw` is the page's JSON file. With `options`, localized values are read
 * in `options.locale` with Payload's fallback rule; without, values are returned as stored.
 * Missing fields get their `defaultValue` or an empty value. With `theme` (the page's setting),
 * the result has the page's theme, else its default.
 */
export const flattenPage = (
  page: PageDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions,
  theme: ResolvedTheme = null,
): PageContent => {
  const stored = normalizePage(
    { ...page, kind: 'page' },
    sections,
    raw,
    options?.localization ?? false,
  )
  return {
    order: shownOrder(page, stored.order),
    sections: flattenSections(page, sections, stored, options),
    seo: toSeo(flattenData(seoFields, asObject(stored.seo), options ?? null)),
    ...(theme ? { theme: stored.theme ?? theme.defaultValue } : {}),
  }
}

/** One locale of a global, read as `flattenPage` reads a page. */
export const flattenGlobal = (
  global: GlobalDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions,
): GlobalContent => {
  const stored = normalizePage(
    { ...global, kind: 'global' },
    sections,
    raw,
    options?.localization ?? false,
  )
  return {
    order: shownOrder(global, stored.order),
    sections: flattenSections(global, sections, stored, options),
  }
}

/** `flattenPage` or `flattenGlobal`, by the document's kind; a global ignores `theme`. */
export const flattenDocument = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions,
  theme: ResolvedTheme = null,
): DocumentContent =>
  page.kind === 'global'
    ? flattenGlobal(page, sections, raw, options)
    : flattenPage(page, sections, raw, options, theme)
