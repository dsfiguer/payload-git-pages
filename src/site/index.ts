import type { Metadata } from 'next'

import { flattenGlobal, flattenPage } from '../shared/content.js'
import type { SectionShape } from '../shared/fields.js'
import type { LocaleOptions } from '../shared/locales.js'
import { pageTheme, resolveThemeOption, type ThemeOption } from '../shared/theme.js'
import type {
  GlobalContent,
  GlobalDefinition,
  Localization,
  PageContent,
  PageDefinition,
  Seo,
} from '../types.js'

export type { LocaleOptions, ThemeOption }

export type GetPageOptions = {
  /** The locale to read; needs `localization`. Without both, values are returned as stored. */
  locale?: string
  localization?: Localization
  /** The plugin's `theme` option. With it on, the result has the page's `theme`. */
  theme?: ThemeOption
}

/**
 * One locale of a page; `raw` is the page's JSON file. With `options`, localized values are read
 * in `options.locale` with Payload's fallback rule; without, values are returned as stored.
 * Missing fields get their `defaultValue` or an empty value. With `options.theme` (the plugin's
 * option) the result also has the page's `theme`: its stored value, else the default; pages with
 * `theme: false` have none.
 */
export const getPage = (
  page: PageDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: GetPageOptions,
): PageContent =>
  flattenPage(
    page,
    sections,
    raw,
    options?.locale !== undefined && options.localization !== undefined
      ? { locale: options.locale, localization: options.localization }
      : undefined,
    pageTheme(page, resolveThemeOption(options?.theme)),
  )

export type GetGlobalOptions = {
  /** The locale to read; needs `localization`. Without both, values are returned as stored. */
  locale?: string
  localization?: Localization
}

/**
 * One locale of a global; `raw` is the global's JSON file. Reads as `getPage` does, without
 * `seo` and `theme`.
 */
export const getGlobal = (
  global: GlobalDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: GetGlobalOptions,
): GlobalContent =>
  flattenGlobal(
    global,
    sections,
    raw,
    options?.locale !== undefined && options.localization !== undefined
      ? { locale: options.locale, localization: options.localization }
      : undefined,
  )

/**
 * Spread on a section's root element so clicking it in the preview opens its fields. For a
 * section of a global, pass the global's slug: `sectionAttrs(id, { global: 'header' })`.
 */
export const sectionAttrs = (
  id: string,
  options?: { global?: string },
): { 'data-global'?: string; 'data-section': string } => ({
  'data-section': id,
  ...(options?.global === undefined ? {} : { 'data-global': options.global }),
})

/** Next.js metadata for a page's SEO tab. Empty fields are left out so your layout's defaults apply. */
export const seoMetadata = (seo: Seo): Metadata => ({
  alternates: seo.canonical ? { canonical: seo.canonical } : undefined,
  description: seo.description || undefined,
  openGraph: seo.image
    ? {
        images: [
          {
            url: seo.image.src,
            ...(seo.image.alt && { alt: seo.image.alt }),
            ...(seo.image.width !== null && { width: seo.image.width }),
            ...(seo.image.height !== null && { height: seo.image.height }),
          },
        ],
      }
    : undefined,
  robots: seo.noIndex ? { index: false } : undefined,
  title: seo.title || undefined,
})
