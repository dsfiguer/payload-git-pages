import type { Localization, PageContent, PageDefinition, StoredContent } from '../types.js'
import type { SectionShape } from './fields.js'
import { stableStringify } from './json.js'
import { convertLocalized, flattenData, type LocaleOptions } from './locales.js'
import { asObject, objectEntries } from './objects.js'
import { seoFields, toSeo } from './seo.js'

/**
 * Stored content in its stored shape: every stored section that is an object is kept, every
 * defined section is an object, and values of fields whose `localized` changed are converted.
 * No defaults are filled in; `flattenPage` does that for one locale.
 */
export const normalizePage = (
  page: PageDefinition,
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
  return {
    sections: out,
    seo: convertLocalized(seoFields, asObject(root.seo), localization),
  }
}

export const serializeContent = (content: StoredContent): string => stableStringify(content)

/**
 * One locale of a page; `raw` is the page's JSON file. With `options`, localized values are read
 * in `options.locale` with Payload's fallback rule; without, values are returned as stored.
 * Missing fields get their `defaultValue` or an empty value.
 */
export const flattenPage = (
  page: PageDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: LocaleOptions,
): PageContent => {
  const stored = normalizePage(page, sections, raw, options?.localization ?? false)
  const out: PageContent['sections'] = { ...stored.sections }
  for (const { id, type } of page.sections) {
    const definition = sections.find((section) => section.slug === type)
    if (definition) {
      out[id] = flattenData(definition.fields, asObject(stored.sections[id]), options ?? null)
    }
  }
  return { sections: out, seo: toSeo(flattenData(seoFields, stored.seo, options ?? null)) }
}
