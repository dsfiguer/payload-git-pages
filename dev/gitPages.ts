import path from 'node:path'

import {
  defineSection,
  type GlobalDefinition,
  imageField,
  linkField,
  type PageDefinition,
} from '@dsfiguer/payload-git-pages'

import { temporaryDirectory } from './helpers/temporaryDirectory.js'

export const siteRoot = path.join(temporaryDirectory, 'site')

const hero = defineSection({
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', localized: true, maxLength: 80, required: true },
    { name: 'text', type: 'richText', localized: true },
    imageField({ name: 'image' }),
    { name: 'links', type: 'array', fields: [linkField({ name: 'link', localized: true })] },
  ],
  label: 'Hero',
  summaryField: 'heading',
})

const servicesList = defineSection({
  slug: 'services-list',
  fields: [
    { name: 'heading', type: 'text', localized: true },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'title', type: 'text', localized: true, required: true },
        { name: 'description', type: 'textarea', localized: true },
        { name: 'featured', type: 'checkbox' },
        imageField({ name: 'photo' }),
      ],
    },
    {
      name: 'columns',
      type: 'select',
      defaultValue: '2',
      options: [
        { label: 'Two columns', value: '2' },
        { label: 'Three columns', value: '3' },
      ],
    },
  ],
  label: 'Services list',
  summaryField: 'heading',
})

const callout = defineSection({
  slug: 'callout',
  fields: [
    { name: 'body', type: 'richText', localized: true },
    linkField({ name: 'link', localized: true }),
    { name: 'showBorder', type: 'checkbox', defaultValue: true },
  ],
  label: 'Callout',
})

const menu = defineSection({
  slug: 'menu',
  fields: [
    {
      name: 'items',
      type: 'array',
      fields: [linkField({ name: 'link', localized: true, required: true })],
    },
  ],
  label: 'Menu',
})

/** Documents of Payload collections: a form of the form builder plugin and an uploaded photo. */
const contact = defineSection({
  slug: 'contact',
  fields: [
    { name: 'heading', type: 'text', localized: true },
    { name: 'form', type: 'relationship', relationTo: 'forms' },
    { name: 'photo', type: 'upload', relationTo: 'media' },
  ],
  label: 'Contact',
  summaryField: 'heading',
})

const home: PageDefinition = {
  slug: 'home',
  label: 'Home',
  sections: [
    { id: 'hero', type: 'hero' },
    { id: 'services', type: 'services-list' },
  ],
}

const aboutUs: PageDefinition = {
  slug: 'about-us',
  label: 'About us',
  sections: [
    { id: 'intro', type: 'hero' },
    { id: 'note', type: 'callout' },
    { id: 'contact', type: 'contact' },
  ],
}

/** Site-wide content: the menu in the site's header. The preview shows it on the home page. */
export const header: GlobalDefinition = {
  slug: 'header',
  label: 'Header menu',
  previewPage: 'home',
  sections: [{ id: 'menu', type: 'menu' }],
}

export const contentDir = 'content/pages'

export const globalsDir = 'content/globals'

/** The language the site shows without `?locale=`. */
export const defaultLocale = 'en'

/** A page's path on the dev site: `/`, `/<slug>`, and `?locale=<code>` outside the default language. */
export const pagePath = ({ locale, slug }: { locale: null | string; slug: string }): string =>
  `${slug === 'home' ? '/' : `/${slug}`}${locale && locale !== defaultLocale ? `?locale=${locale}` : ''}`

export const mediaDir = 'public/content-media'

/** Every page has a light/dark setting; the site renders it as the page's colours. */
export const theme = true

/** The site's `createSite<typeof sections>` asks for one component per slug listed here. */
export const sections = [hero, servicesList, callout, menu, contact]

export const pages: PageDefinition[] = [home, aboutUs]

export const globals: GlobalDefinition[] = [header]
