import { imageField } from '@dsfiguer/payload-git-pages'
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

const image = { alt: 'Blue', focalX: null, focalY: null, height: 1, src: '/a.png', width: 1 }

test('a component gets a value of its field type, whatever a page file written by hand holds', () => {
  const shapes = [
    {
      slug: 'hero',
      fields: [
        { name: 'heading', type: 'text' as const },
        { name: 'text', type: 'richText' as const },
        { name: 'count', type: 'number' as const },
        { name: 'featured', type: 'checkbox' as const },
        { name: 'year', type: 'text' as const },
        { name: 'items', type: 'array' as const, fields: [imageField({ name: 'image' })] },
        { name: 'links', type: 'array' as const, fields: [{ name: 'url', type: 'text' as const }] },
        imageField({ name: 'image' }),
        { name: 'data', type: 'json' as const },
        { name: 'price', type: 'number' as const },
        { name: 'visible', type: 'checkbox' as const },
        { name: 'place', type: 'point' as const },
      ],
      label: 'Hero',
    },
  ]

  const { hero } = getPage(page, shapes, {
    sections: {
      hero: {
        count: { value: 1 },
        data: { any: ['thing'] },
        featured: { yes: true },
        heading: { text: 'Hi' },
        image: { alt: 'No file' },
        items: ['one', null, { id: 'a', image }],
        links: { url: '/' },
        place: 'Berlin',
        price: '12 EUR',
        text: 'Plain text',
        visible: 'no',
        year: 2024,
      },
    },
  }).sections

  expect(hero).toEqual({
    count: null,
    data: { any: ['thing'] },
    featured: false,
    heading: '',
    image: null,
    items: [{ id: 'a', image }],
    links: [],
    place: null,
    price: null,
    text: null,
    visible: false,
    year: 2024,
  })
})

const shapesWith = (hasMany: boolean) => [
  {
    slug: 'hero',
    fields: [
      { name: 'color', type: 'select' as const, hasMany, options: ['red', 'blue'] },
      { name: 'form', type: 'relationship' as const, hasMany, relationTo: 'forms' as const },
      hasMany
        ? { name: 'tag', type: 'text' as const, hasMany }
        : { name: 'tag', type: 'text' as const },
    ],
    label: 'Hero',
  },
]

const readWith = (hasMany: boolean, hero: Record<string, unknown>) =>
  getPage(page, shapesWith(hasMany), { sections: { hero } }).sections.hero

test('a value saved before `hasMany` changed is read as the field is now', () => {
  expect(readWith(true, { color: 'red', form: 7, tag: 'one' })).toEqual({
    color: ['red'],
    form: [7],
    tag: ['one'],
  })
  expect(readWith(true, { color: null, tag: '' })).toEqual({ color: [], form: [], tag: [] })
  expect(readWith(false, { color: ['red', 'blue'], form: [7, 8], tag: [] })).toEqual({
    color: 'red',
    form: 7,
    tag: '',
  })
})

test('without a locale, localized values are still returned as stored', () => {
  const shapes = [
    {
      slug: 'hero',
      fields: [
        { name: 'heading', type: 'text' as const, localized: true },
        imageField({ name: 'image', localized: true }),
      ],
      label: 'Hero',
    },
  ]
  const hero = { heading: { en: 'Hi', es: 'Hola' }, image: { en: image } }

  expect(getPage(page, shapes, { sections: { hero } }).sections.hero).toEqual(hero)
})

test('the rows of a default value get the defaults of their own fields', () => {
  const shapes = [
    {
      slug: 'hero',
      fields: [
        {
          name: 'items',
          type: 'array' as const,
          defaultValue: [{ title: 'First' }],
          fields: [
            { name: 'title', type: 'text' as const },
            { name: 'size', type: 'text' as const, defaultValue: 'large' },
            { name: 'tags', type: 'text' as const, hasMany: true },
          ],
        },
      ],
      label: 'Hero',
    },
  ]

  expect(getPage(page, shapes, { sections: {} }).sections.hero?.items).toEqual([
    { size: 'large', tags: [], title: 'First' },
  ])
})
