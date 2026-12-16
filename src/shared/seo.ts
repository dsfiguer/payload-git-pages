import type { Field } from 'payload'

import { imageField } from '../fields/helpers.js'
import type { Seo, SiteDocument } from '../types.js'
import { toImageValue } from './images.js'
import type { JsonObject } from './objects.js'

const CANONICAL_PATTERN = /^(?:\/(?!\/)|https?:\/\/)/

/** The fields on every page's SEO tab. */
export const seoFields: Field[] = [
  { name: 'title', type: 'text', label: 'Title', localized: true, maxLength: 70 },
  { name: 'description', type: 'textarea', label: 'Description', localized: true, maxLength: 160 },
  imageField({ name: 'image', label: 'Share image' }),
  {
    name: 'canonical',
    type: 'text',
    admin: {
      description:
        'Only set this if the same content lives at another URL. Leave empty to use this page’s own URL.',
    },
    label: 'Canonical URL',
    validate: (value: unknown) =>
      value == null || value === '' || (typeof value === 'string' && CANONICAL_PATTERN.test(value))
        ? true
        : 'Enter a full URL (https://…) or a path starting with /.',
  },
  { name: 'noIndex', type: 'checkbox', label: 'Hide this page from search engines' },
]

/** The SEO fields of a page or global: globals have none. */
export const seoFieldsOf = (page: Pick<SiteDocument, 'kind'>): Field[] =>
  page.kind === 'page' ? seoFields : []

/** One locale's SEO fields as a `Seo`: missing or wrong-typed values become empty ones. */
export const toSeo = (data: JsonObject): Seo => ({
  canonical: typeof data.canonical === 'string' ? data.canonical : '',
  description: typeof data.description === 'string' ? data.description : '',
  image: toImageValue(data.image),
  noIndex: data.noIndex === true,
  title: typeof data.title === 'string' ? data.title : '',
})

export const emptySeo = (): Seo => ({
  canonical: '',
  description: '',
  image: null,
  noIndex: false,
  title: '',
})
