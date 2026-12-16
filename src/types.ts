import type { Field } from 'payload'

export type SectionDefinition = {
  /** Payload fields. `upload`, `relationship` and `join` are refused; use `imageField()` for images. */
  fields: Field[]
  /** Name of the generated TypeScript interface; defaults to PascalCase slug + `Section`. */
  interfaceName?: string
  label: string
  /** Lowercase letters, digits and `-`; unique among section types. */
  slug: string
  /** Name of a top-level field to summarize the collapsed section by. */
  summaryField?: string
}

export type PageDefinition = {
  label: string
  /** The sections the page shows, in order. Each `id` is unique on the page. */
  sections: readonly { id: string; type: string }[]
  /** Lowercase letters, digits and `-`; names the page's file. */
  slug: string
  /** Turns the page's light/dark setting off (`false`), or on (`true`, needs the `theme` option). Follows `theme` by default. */
  theme?: boolean
}

/** A page's light/dark setting. */
export type Theme = 'dark' | 'light'

/** A preview screen size, in CSS pixels. */
export type PreviewBreakpoint = { height: number; label: string; width: number }

/** An uploaded image: `src` is `<media.publicPath>/<file>`. */
export type ImageValue = {
  alt: string
  /** 0 to 100, Payload's focal point convention. */
  focalX: null | number
  focalY: null | number
  height: null | number
  src: string
  width: null | number
}

/** A page's SEO tab, in one locale. */
export type Seo = {
  canonical: string
  description: string
  image: ImageValue | null
  noIndex: boolean
  title: string
}

/** Page content as stored in the page's file: localized values keyed by locale code. */
export type StoredContent = {
  sections: Record<string, Record<string, unknown>>
  seo: Record<string, unknown>
  /** Once per page, not localized; only on pages with a theme, and only once an editor chose one. */
  theme?: Theme
}

/** Page content in one locale, as `getPage` returns it. */
export type PageContent = {
  sections: Record<string, Record<string, unknown>>
  seo: Seo
  /** The page's value or the default; only on pages with a theme. */
  theme?: Theme
}

/** A git commit author. */
export type Author = { email: string; name: string }

/**
 * Payload's `localization` config, as written or sanitized, or `false` for none. Only the parts
 * the plugin reads.
 */
export type Localization =
  | false
  | {
      defaultLocale: string
      fallback?: boolean
      locales: readonly (
        | string
        | { code: string; fallbackLocale?: string | string[]; label?: unknown }
      )[]
    }
