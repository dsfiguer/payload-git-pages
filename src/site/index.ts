import type { Metadata } from 'next'

import { SEO_MARKER } from '../shared/constants.js'
import { flattenGlobal, flattenPage } from '../shared/content.js'
import type { SectionShape } from '../shared/fields.js'
import type { LocaleOptions } from '../shared/locales.js'
import { siteContent } from '../shared/siteValues.js'
import { pageTheme, resolveThemeOption, type ThemeOption } from '../shared/theme.js'
import type {
  GlobalContent,
  GlobalDefinition,
  Localization,
  PageContent,
  PageDefinition,
  Seo,
} from '../types.js'

export { sectionAttrs } from '../shared/sectionAttrs.js'
export type { LocaleOptions, ThemeOption }

export type GetPageOptions = {
  /** The locale to read; needs `localization`, which may be false. Without both, values are returned as stored. */
  locale?: string
  /** Payload's `localization`; false when the site has none. */
  localization?: Localization
  /** The plugin's `theme` option. With it on, the result has the page's `theme`. */
  theme?: ThemeOption
}

const localeOptionsOf = (
  options: GetGlobalOptions | undefined,
): LocaleOptions | false | undefined => {
  const { locale, localization } = options ?? {}
  if (localization === false) {
    return locale === undefined ? false : { locale, localization }
  }
  return localization && locale !== undefined ? { locale, localization } : undefined
}

/**
 * One locale of a page; `raw` is the page's JSON file. With `options`, localized values are read
 * in `options.locale` with Payload's fallback rule; without, values are returned as stored. With
 * `localization: false`, what was stored by language before is read in
 * `options.locale` if given, else in the language with the most values.
 * Missing fields get their `defaultValue` or an empty value, and a value that does not fit its
 * field is read as one that does, or as empty. With `options.theme` (the plugin's
 * option) the result also has the page's `theme`: its stored value, else the default; pages with
 * `theme: false` have none.
 */
export const getPage = (
  page: PageDefinition,
  sections: readonly SectionShape[],
  raw: unknown,
  options?: GetPageOptions,
): PageContent => {
  const localeOptions = localeOptionsOf(options)
  return siteContent(
    page,
    sections,
    flattenPage(
      page,
      sections,
      raw,
      localeOptions,
      pageTheme(page, resolveThemeOption(options?.theme)),
    ),
    localeOptions === undefined,
  )
}

export type GetGlobalOptions = {
  /** The locale to read; needs `localization`, which may be false. Without both, values are returned as stored. */
  locale?: string
  /** Payload's `localization`; false when the site has none. */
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
): GlobalContent => {
  const localeOptions = localeOptionsOf(options)
  return siteContent(
    global,
    sections,
    flattenGlobal(global, sections, raw, localeOptions),
    localeOptions === undefined,
  )
}

/**
 * Next.js metadata for a page's SEO tab. Empty fields are left out so your layout's defaults apply.
 * It also marks the page, so the editor offers that tab.
 */
export const seoMetadata = (seo: Seo): Metadata => ({
  other: { [SEO_MARKER]: 'on' },
  // Next.js drops the layout's value for every key that is present, also when it is undefined.
  ...(seo.canonical && { alternates: { canonical: seo.canonical } }),
  ...(seo.description && { description: seo.description }),
  ...(seo.image && {
    openGraph: {
      images: [
        {
          url: seo.image.src,
          ...(seo.image.alt && { alt: seo.image.alt }),
          ...(seo.image.width !== null && { width: seo.image.width }),
          ...(seo.image.height !== null && { height: seo.image.height }),
        },
      ],
    },
  }),
  ...(seo.noIndex && { robots: { index: false } }),
  ...(seo.title && { title: seo.title }),
})
