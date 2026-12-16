import type { PageDefinition, SiteDocument, Theme } from '../types.js'

export const THEMES: readonly Theme[] = ['light', 'dark']

export const isTheme = (value: unknown): value is Theme => value === 'light' || value === 'dark'

/** The `theme` option as written: `true` means `{ defaultValue: 'light' }`. */
export type ThemeOption = boolean | { defaultValue?: Theme }

/** The `theme` option resolved; null when themes are off. */
export type ResolvedTheme = null | { defaultValue: Theme }

/** A theme option without validation, for the site and admin; the plugin validates its own. */
export const resolveThemeOption = (option: ThemeOption | undefined): ResolvedTheme => {
  if (option === undefined || option === false) {
    return null
  }
  const defaultValue =
    typeof option === 'object' && isTheme(option.defaultValue) ? option.defaultValue : 'light'
  return { defaultValue }
}

/** The theme setting `page` has: null when the page turns it off or the `theme` option is off. */
export const pageTheme = (
  page: Pick<PageDefinition, 'theme'>,
  theme: ResolvedTheme,
): ResolvedTheme => (page.theme === false ? null : theme)

/** The theme setting of a page or global: a global never has one. */
export const documentTheme = (
  page: Pick<SiteDocument, 'kind' | 'theme'>,
  theme: ResolvedTheme,
): ResolvedTheme => (page.kind === 'global' ? null : pageTheme(page, theme))

/** Whether `page` has a light/dark setting under the resolved plugin options. */
export const pageHasTheme = (
  page: Pick<PageDefinition, 'theme'>,
  resolved: { theme: ResolvedTheme },
): boolean => pageTheme(page, resolved.theme) !== null
