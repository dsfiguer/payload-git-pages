import { imageField, type SectionDefinition } from '@dsfiguer/payload-git-pages'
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

test('with `localization: false` content stored by language is read in one', () => {
  const shapes = [
    {
      slug: 'hero',
      fields: [{ name: 'heading', type: 'text' as const, localized: true }],
      label: 'Hero',
    },
  ]
  const raw = { sections: { hero: { heading: { en: 'Hi', es: 'Hola' } } } }

  expect(getPage(page, shapes, raw, { localization: false }).sections.hero?.heading).toBe('Hi')
})

const readUnlocalized = (fields: SectionDefinition['fields'], hero: Record<string, unknown>) =>
  getPage(
    page,
    [{ slug: 'hero', fields, label: 'Hero' }],
    { sections: { hero } },
    {
      localization: false,
    },
  ).sections.hero

test('without localization only values stored by language are read as such', () => {
  const data = { name: 'data', type: 'json' as const, localized: true }
  const heading = { name: 'heading', type: 'text' as const, localized: true }
  const words = { en: 'Hi', es: 'Hola' }
  const card = {
    name: 'card',
    type: 'group' as const,
    fields: [{ name: 'label', type: 'text' as const }],
    localized: true,
  }

  // Nothing else is stored by language, so these may be the field's own keys.
  expect(readUnlocalized([data, heading], { data: words, heading: 'Hi' })).toMatchObject({
    data: words,
  })
  expect(readUnlocalized([data, heading], { data: words, heading: words })).toMatchObject({
    data: 'Hi',
  })
  expect(
    readUnlocalized([{ ...data, localized: false }, heading], { data: words, heading: words }),
  ).toMatchObject({ data: words, heading: 'Hi' })
  // `nav` is a language too, but `cta` is none.
  expect(
    readUnlocalized([card], { card: { cta: { label: 'Buy' }, nav: { label: 'Go' } } }),
  ).toMatchObject({
    card: { cta: { label: 'Buy' }, nav: { label: 'Go' } },
  })
  // A site may name its locales freely.
  expect(readUnlocalized([heading], { heading: { us: 'Hi' } })).toMatchObject({ heading: 'Hi' })
})

const label = { name: 'label', type: 'text' as const }
const richBody = (text: string) => ({ root: { children: [{ text }] } })

test('a site that never had localization keeps objects whose keys are short words', () => {
  const sizes = { lg: { label: 'L' }, sm: { label: 'S' } }

  expect(
    readUnlocalized(
      [
        { name: 'sizes', type: 'group', fields: [label] },
        { name: 'body', type: 'richText' },
      ],
      { body: { alt: 'Photo', src: '/a.png' }, sizes },
    ),
  ).toMatchObject({ body: { alt: 'Photo', src: '/a.png' }, sizes })
})

test('keys that cannot be locales are not read as languages', () => {
  const data = { description: { b: 2 }, label: { a: 1 } }

  expect(
    readUnlocalized(
      [
        { ...label, localized: true },
        { name: 'data', type: 'json', localized: true },
      ],
      { data, label: { description: 'Long', href: '/x', label: 'Buy' } },
    ),
  ).toMatchObject({ data, label: '' })
})

test('without localization each kind of localized field is read in one language', () => {
  const localized = true
  const read = readUnlocalized(
    [
      { name: 'body', type: 'richText', localized },
      imageField({ name: 'photo', localized }),
      { name: 'tags', type: 'array', fields: [label], localized },
      { name: 'card', type: 'group', fields: [{ ...label, localized }], localized },
      { name: 'empty', type: 'group', fields: [label], localized },
      { name: 'data', type: 'json', localized },
    ],
    {
      body: { gb: richBody('Colour'), us: richBody('Color') },
      card: { us: { label: { gb: 'Grey', us: 'Gray' } } },
      data: { fr: 3, gb: 1, us: 2 },
      empty: { gb: null, us: null },
      photo: { us: image },
      // Empty in the language read, so a save must not drop the only rows.
      tags: { gb: [{ id: 'a', label: 'Kept' }], us: [] },
    },
  )

  expect(read).toEqual({
    body: richBody('Color'),
    card: { label: 'Gray' },
    data: 2,
    empty: { label: '' },
    photo: image,
    tags: [{ id: 'a', label: 'Kept' }],
  })
})

test('a site without localization can still ask for one of the stored languages', () => {
  const heading = { name: 'heading', type: 'text' as const, localized: true }
  const shapes = [{ slug: 'hero', fields: [heading], label: 'Hero' }]
  const raw = { sections: { hero: { heading: { en: 'Hi', es: 'Hola' } } } }

  expect(
    getPage(page, shapes, raw, { locale: 'es', localization: false }).sections.hero?.heading,
  ).toBe('Hola')
})
