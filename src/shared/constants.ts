export const PACKAGE_NAME = '@dsfiguer/payload-git-pages'

/** The hidden collection that carries every page's fields for form state, validation and types. */
export const FIELDS_COLLECTION_SLUG = 'git-pages-fields'

/** Marks a field made by `imageField()`; stored in `admin.custom.gitPages`, which reaches the client. */
export const IMAGE_FIELD_MARK = 'git-pages-image'

export const SLUG_PATTERN: RegExp = /^[a-z0-9-]+$/

/** A GitHub token: visible ASCII only, so it can go in a header and never carries a line break. */
export const TOKEN_PATTERN: RegExp = /^[\x21-\x7e]+$/

/** The `<meta>` name by which a page says it builds its metadata from the SEO fields. */
export const SEO_MARKER = 'git-pages:seo'

export const i18nNamespace = 'git-pages'
