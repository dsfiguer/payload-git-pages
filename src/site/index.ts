import type { Metadata } from 'next'

import { flattenPage } from '../shared/content.js'
import type { SectionShape } from '../shared/fields.js'
import type { LocaleOptions } from '../shared/locales.js'
import { pageTheme, resolveThemeOption, type ThemeOption } from '../shared/theme.js'
import type { Localization, PageContent, PageDefinition, Seo } from '../types.js'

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

/** Spread on a section's root element so clicking it in the preview opens its fields. */
export const sectionAttrs = (id: string): { 'data-section': string } => ({ 'data-section': id })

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
