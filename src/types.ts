import type { Field } from 'payload'

export type SectionDefinition = {
  /**
   * Payload fields. `relationship` and `upload` store ids; the site gets the documents. `join` is
   * refused. `imageField()` keeps an image in git instead of in a collection.
   */
  fields: Field[]
  /**
   * Name of the generated TypeScript interface; defaults to PascalCase slug + `Section`. Unique
   * among section types.
   */
  interfaceName?: string
  label: string
  /** Lowercase letters, digits and `-`; unique among section types. */
  slug: string
  /** Name of a top-level field to summarize the collapsed section by. */
  summaryField?: string
}

export type PageDefinition = {
  label: string
  /**
   * Whether editors may change the order of the sections. Defaults to true; with `false` the
   * order is always the one in `sections`.
   */
  reorder?: boolean
  /** The sections the page shows, in order. Each `id` is unique on the page. */
  sections: readonly { id: string; type: string }[]
  /** Lowercase letters, digits and `-`; names the page's file. */
  slug: string
  /** Turns the page's light/dark setting off (`false`), or on (`true`, needs the `theme` option). Follows `theme` by default. */
  theme?: boolean
}

/** Site-wide content such as a menu or footer: built from sections like a page, with no URL of its own. */
export type GlobalDefinition = {
  label: string
  /** The page the live preview shows while the global is edited. Defaults to the first page. */
  previewPage?: string
  /**
   * Whether editors may change the order of the sections. Defaults to true; with `false` the
   * order is always the one in `sections`.
   */
  reorder?: boolean
  /** The sections the global shows, in order. Each `id` is unique in the global. */
  sections: readonly { id: string; type: string }[]
  /** Lowercase letters, digits and `-`; names the global's file. Unique among pages and globals. */
  slug: string
}

export type DocumentKind = 'global' | 'page'

/**
 * A page or a global with its kind: what the commands, endpoints and editor work on. Both are
 * edited the same way, so code that handles either calls it `page`. Only pages have `theme`,
 * only globals have `previewPage`.
 */
export type SiteDocument = {
  kind: DocumentKind
  label: string
  previewPage?: string
  reorder?: boolean
  sections: readonly { id: string; type: string }[]
  slug: string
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

/** A page's or global's content as stored in its file: localized values keyed by locale code. */
export type StoredContent = {
  /** Section ids, for every locale; only once an editor changed the order. */
  order?: string[]
  sections: Record<string, Record<string, unknown>>
  /** Pages only. */
  seo?: Record<string, unknown>
  /** Once per page, not localized; only on pages with a theme, and only once an editor chose one. */
  theme?: Theme
}

/** Page content in one locale, as `getPage` returns it. */
export type PageContent = {
  /** The ids of the page's sections in the order to show them. */
  order: string[]
  sections: Record<string, Record<string, unknown>>
  seo: Seo
  /** The page's value or the default; only on pages with a theme. */
  theme?: Theme
}

/** A global's content in one locale, as `getGlobal` returns it. */
export type GlobalContent = {
  /** The ids of the global's sections in the order to show them. */
  order: string[]
  sections: Record<string, Record<string, unknown>>
}

/** What the live preview shows: a page's content, or a global's. */
export type DocumentContent = GlobalContent | PageContent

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
