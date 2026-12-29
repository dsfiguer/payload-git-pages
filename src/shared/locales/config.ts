import type { Localization } from '../../types.js'

export type LocaleOptions = {
  locale: string
  localization: Localization
  /**
   * Reads the locale's own values, for a form that saves them again. A value it would inherit is
   * null: an empty one of the field's type would be saved as its own and stop the fallback.
   */
  ownValues?: boolean
  /** Keeps a null array or blocks value, which Payload's validation accepts where `[]` may not be. */
  keepNullRows?: boolean
}

type LocaleEntry = { code: string; fallbackLocale?: string | string[] }

const entriesOf = (localization: Localization): LocaleEntry[] =>
  localization
    ? localization.locales.map((entry) => (typeof entry === 'string' ? { code: entry } : entry))
    : []

export const localeCodes = (localization: Localization): string[] =>
  entriesOf(localization).map(({ code }) => code)

/**
 * The locales read for `locale`, in order: itself, then its own `fallbackLocale` (one or a list),
 * else `defaultLocale`, Payload's documented rule. Just `[locale]` when fallback is off.
 */
export const fallbackChain = (localization: Localization, locale: string): string[] => {
  if (!localization || localization.fallback === false) {
    return [locale]
  }
  const own = entriesOf(localization).find(({ code }) => code === locale)?.fallbackLocale
  const rest = own ? (Array.isArray(own) ? own : [own]) : [localization.defaultLocale]
  return [...new Set([locale, ...rest])]
}
