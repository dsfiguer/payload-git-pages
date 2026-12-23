import { getPage, seoMetadata } from '@dsfiguer/payload-git-pages/site'
import { createElement } from 'react'
import { expect, test } from 'vitest'

import { diffPage } from '../src/shared/diff.js'

const sections = [
  {
    slug: 'hero',
    fields: [
      { name: 'tags', type: 'text' as const, hasMany: true },
      { name: 'featured', type: 'checkbox' as const, label: { en: 'Featured', es: 'Destacado' } },
      {
        name: 'size',
        type: 'select' as const,
        label: { en: 'Size' },
        options: [
          { label: { en: 'Small', es: 'Pequeño' }, value: 's' },
          { label: { en: 'Large', es: 'Grande' }, value: 'l' },
        ],
      },
      {
        name: 'colors',
        type: 'select' as const,
        hasMany: true,
        options: [
          { label: 'Red', value: 'r' },
          { label: createElement('span', null, 'Blue'), value: 'b' },
        ],
      },
    ],
    label: 'Hero',
  },
]

const page = { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }

test('a text list without a value reads as an empty list', () => {
  expect(getPage(page, sections, { sections: {} }).sections.hero?.tags).toEqual([])
})

test('empty SEO fields keep the defaults of the layout', () => {
  const empty = { canonical: '', description: '', image: null, noIndex: false, title: '' }

  // Next.js drops the layout's value for every key that is present, also when it is undefined.
  expect(Object.keys(seoMetadata(empty))).toEqual(['other'])
  expect(seoMetadata({ ...empty, title: 'About us' })).toMatchObject({ title: 'About us' })
})

test('a version comparison is worded in the language of the admin', () => {
  const spanish: Record<string, string> = { no: 'No', seo: 'Buscadores', yes: 'Sí' }

  const diffs = diffPage(
    { ...page, kind: 'page' },
    sections,
    { sections: { hero: { featured: false, size: 's' } }, seo: { title: 'Before' } },
    { sections: { hero: { featured: true, size: 'l' } }, seo: { title: 'After' } },
    {
      language: { fallbackLanguage: 'en', language: 'es' },
      localization: false,
      t: (key) => spanish[key] ?? key,
    },
  )

  expect(diffs).toMatchObject([
    {
      changes: [
        { after: 'Sí', before: 'No', label: 'Destacado' },
        { after: 'Grande', before: 'Pequeño', label: 'Size' },
      ],
    },
    { label: 'Buscadores' },
  ])
})

test('a version comparison lists the values of fields that hold several', () => {
  const diffs = diffPage(
    { ...page, kind: 'page' },
    sections,
    { sections: { hero: { colors: ['r'], tags: ['one'] } } },
    { sections: { hero: { colors: ['r', 'b'], tags: ['one', 'two'] } } },
    { language: { language: 'en' }, localization: false, t: (key) => key },
  )

  expect(diffs).toMatchObject([
    {
      changes: [
        { after: 'one, two', before: 'one', label: 'Tags' },
        // A label that is a React element cannot be shown as text: the stored value is.
        { after: 'Red, b', before: 'Red', label: 'Colors' },
      ],
    },
  ])
})
