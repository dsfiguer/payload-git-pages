export const PACKAGE_NAME = '@dsfiguer/payload-git-pages'

/** The hidden collection that carries every page's fields for form state, validation and types. */
export const FIELDS_COLLECTION_SLUG = 'git-pages-fields'

/** Marks a field made by `imageField()`; stored in `admin.custom.gitPages`, which reaches the client. */
export const IMAGE_FIELD_MARK = 'git-pages-image'

export const SLUG_PATTERN: RegExp = /^[a-z0-9-]+$/

export const i18nNamespace = 'git-pages'
