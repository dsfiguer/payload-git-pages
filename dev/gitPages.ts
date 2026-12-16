import path from 'node:path'

import {
  imageField,
  linkField,
  type PageDefinition,
  type SectionDefinition,
} from '@dsfiguer/payload-git-pages'

import { temporaryDirectory } from './helpers/temporaryDirectory.js'

export const siteRoot = path.join(temporaryDirectory, 'site')

const hero: SectionDefinition = {
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', localized: true, maxLength: 80, required: true },
    { name: 'text', type: 'richText', localized: true },
    imageField({ name: 'image' }),
    {
      name: 'theme',
      type: 'select',
      defaultValue: 'light',
      options: [
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' },
      ],
    },
    { name: 'links', type: 'array', fields: [linkField({ name: 'link', localized: true })] },
  ],
  label: 'Hero',
  summaryField: 'heading',
}

const servicesList: SectionDefinition = {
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
}

const callout: SectionDefinition = {
  slug: 'callout',
  fields: [
    { name: 'body', type: 'richText', localized: true },
    linkField({ name: 'link', localized: true }),
    { name: 'showBorder', type: 'checkbox', defaultValue: true },
  ],
  label: 'Callout',
}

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
  ],
}

export const contentDir = 'content/pages'

export const mediaDir = 'public/content-media'

export const sections: SectionDefinition[] = [hero, servicesList, callout]

export const pages: PageDefinition[] = [home, aboutUs]
