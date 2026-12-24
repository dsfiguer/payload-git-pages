import { imageField } from '@dsfiguer/payload-git-pages'
import { getPage } from '@dsfiguer/payload-git-pages/site'
import { expect, test } from 'vitest'

import { flattenData, setLocaleData } from '../src/shared/locales.js'
import type { PageDefinition, SectionDefinition } from '../src/types.js'

const page: PageDefinition = {
  slug: 'home',
  label: 'Home',
  sections: [{ id: 'hero', type: 'hero' }],
}

const sections: SectionDefinition[] = [
  {
    slug: 'hero',
    fields: [
      { name: 'heading', type: 'text', localized: true },
      { name: 'text', type: 'richText', localized: true },
      { name: 'tags', type: 'array', fields: [{ name: 'tag', type: 'text' }], localized: true },
      {
        name: 'contact',
        type: 'group',
        fields: [
          { name: 'en', type: 'text' },
          { name: 'phone', type: 'text' },
        ],
        localized: true,
      },
      { name: 'plain', type: 'text' },
      { name: 'data', type: 'json', localized: true },
      imageField({ name: 'image', localized: true }),
    ],
    label: 'Hero',
  },
]

const localization = { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] }

const readHero = (hero: Record<string, unknown>, locale = 'en') =>
  getPage(page, sections, { sections: { hero } }, { locale, localization }).sections.hero

const richText = (text: string) => ({ root: { type: 'root', children: [{ text }] } })

test('reads the requested locale and falls back to the default one', () => {
  const heading = { en: 'Hi', es: 'Hola' }

  expect(readHero({ heading }, 'es')?.heading).toBe('Hola')
  expect(readHero({ heading: { en: 'Hi' } }, 'es')?.heading).toBe('Hi')
})

test('still reads content stored for a locale that was removed from the config', () => {
  const hero = readHero({
    heading: { en: 'Hi', fr: 'Salut' },
    tags: { en: [{ id: 'a', tag: 'one' }], fr: [{ id: 'b', tag: 'un' }] },
    text: { en: richText('Hi'), fr: richText('Salut') },
  })

  expect(hero).toMatchObject({
    heading: 'Hi',
    tags: [{ id: 'a', tag: 'one' }],
    text: richText('Hi'),
  })
})

test('reads a field stored only for a removed locale as empty', () => {
  const hero = readHero({ heading: { fr: 'Salut' }, tags: { fr: [{ id: 'b', tag: 'un' }] } })

  expect(hero).toMatchObject({ heading: '', tags: [] })
})

test('never shows the wrapper of a group, rich text or image stored only for a removed locale', () => {
  const image = { alt: 'Bleu', focalX: null, focalY: null, height: 1, src: '/a.png', width: 1 }
  const hero = readHero({
    contact: { fr: { en: '', phone: '123' } },
    image: { fr: image },
    text: { fr: richText('Salut') },
  })

  expect(hero).toMatchObject({ contact: { en: '', phone: '' }, image: null, text: null })
})

test('removed locales may have any code, also one that rows use as a field name', () => {
  const hero = readHero(
    {
      heading: { english: 'Hi' },
      tags: { en: [{ id: 'a', tag: 'one' }], tag: [{ id: 'b', tag: 'x' }] },
    },
    'es',
  )

  expect(hero).toMatchObject({ heading: '', tags: [{ id: 'a', tag: 'one' }] })
})

test('plain json and image values of a field that became localized are not taken apart', () => {
  const data = { en: 'x', timeout: 5 }
  const image = { alt: '', focalX: null, focalY: null, height: 1, src: '/a.png', width: 1 }

  expect(readHero({ data, image })).toMatchObject({ data, image })
})

test('reads the default locale of a field that is no longer localized', () => {
  expect(readHero({ plain: { en: 'Hi', fr: 'Salut' } })?.plain).toBe('Hi')
})

test('a group with a field named like a locale is read as plain content', () => {
  const contact = { en: 'English line', phone: '123' }

  expect(readHero({ contact })?.contact).toEqual(contact)
})

test('a plain value of a field that became localized is read as the default locale', () => {
  expect(readHero({ heading: 'Hi', text: richText('Hi') }, 'es')).toMatchObject({
    heading: 'Hi',
    text: richText('Hi'),
  })
})

test('a row written without an id never gets the id of another row', () => {
  const tags = { en: [{ id: '1', tag: 'first' }, { tag: 'second' }, { tag: 'third' }] }

  const rows = readHero({ tags })?.tags

  expect(rows).toMatchObject([{ id: '1', tag: 'first' }, { tag: 'second' }, { tag: 'third' }])
  expect(new Set(Array.isArray(rows) ? rows.map(({ id }) => id) : []).size).toBe(3)
})

const readFields = (
  fields: SectionDefinition['fields'],
  hero: Record<string, unknown>,
  locale: string,
) =>
  getPage(
    page,
    [{ slug: 'hero', fields, label: 'Hero' }],
    { sections: { hero } },
    { locale, localization },
  ).sections.hero

test('rows keep their translations when the list becomes localized instead of its fields', () => {
  const items = [
    { id: 'a', title: { en: 'Design', es: 'Diseño' } },
    { id: 'b', title: { en: 'Build' } },
  ]
  const fields: SectionDefinition['fields'] = [
    { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text' }], localized: true },
  ]

  expect(readFields(fields, { items }, 'en')?.items).toEqual([
    { id: 'a', title: 'Design' },
    { id: 'b', title: 'Build' },
  ])
  expect(readFields(fields, { items }, 'es')?.items).toEqual([
    { id: 'a', title: 'Diseño' },
    { id: 'b', title: 'Build' },
  ])
})

test('a group keeps its translations when the group becomes localized instead of its fields', () => {
  const contact = { link: { label: { en: 'Call', es: 'Llamar' } }, phone: '123' }
  const fields: SectionDefinition['fields'] = [
    {
      name: 'contact',
      type: 'group',
      fields: [
        { name: 'link', type: 'group', fields: [{ name: 'label', type: 'text' }] },
        { name: 'phone', type: 'text' },
      ],
      localized: true,
    },
  ]

  expect(readFields(fields, { contact }, 'es')?.contact).toEqual({
    link: { label: 'Llamar' },
    phone: '123',
  })
})

test.each([
  [
    'by id',
    [
      { id: 'b', title: 'Desarrollo' },
      { id: 'a', title: 'Diseño' },
    ],
  ],
  ['by place without ids', [{ title: 'Diseño' }, { title: 'Desarrollo' }]],
])(
  'rows keep their translations when their fields become localized instead: matched %s',
  (_, es) => {
    const items = {
      en: [
        { id: 'a', title: 'Design' },
        { id: 'b', title: 'Build' },
      ],
      es,
    }
    const fields: SectionDefinition['fields'] = [
      { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text', localized: true }] },
    ]

    expect(readFields(fields, { items }, 'en')?.items).toEqual(items.en)
    expect(readFields(fields, { items }, 'es')?.items).toEqual([
      { id: 'a', title: 'Diseño' },
      { id: 'b', title: 'Desarrollo' },
    ])
  },
)

test('rows of another language that cannot be matched never replace a row of the default one', () => {
  const items = {
    en: [
      { id: 'a', title: 'Design' },
      { id: 'b', title: 'Build' },
    ],
    es: [{ id: 'z', title: 'Otro' }],
  }
  const fields: SectionDefinition['fields'] = [
    { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text', localized: true }] },
  ]

  expect(readFields(fields, { items }, 'es')?.items).toEqual(items.en)
})

test('a group whose fields are all named like locales is read as plain content', () => {
  const names = { en: 'Germany', es: 'Alemania' }
  const fields = [
    { name: 'en', type: 'text' as const },
    { name: 'es', type: 'text' as const },
  ]

  expect(readFields([{ name: 'names', type: 'group', fields }], { names }, 'en')?.names).toEqual(
    names,
  )
  expect(
    readFields([{ name: 'names', type: 'group', fields, localized: true }], { names }, 'es')?.names,
  ).toEqual(names)
  const groups = { en: { text: 'a' }, es: { text: 'b' } }
  const groupFields = ['en', 'es'].map((name) => ({
    name,
    type: 'group' as const,
    fields: [{ name: 'text', type: 'text' as const }],
  }))
  expect(
    readFields([{ name: 'names', type: 'group', fields: groupFields }], { names: groups }, 'en')
      ?.names,
  ).toEqual(groups)
})

test('rows that share an id, or have one no form can hold, get ids of their own', () => {
  const rows = [
    { id: 'a', tag: 'first' },
    { id: 'a', tag: 'copied' },
    { id: '', tag: 'empty' },
    { id: 0, tag: 'zero' },
    { id: { x: 1 }, tag: 'object' },
  ]

  const tags = readHero({ tags: { en: rows } })?.tags
  const ids = Array.isArray(tags) ? tags.map(({ id }: { id: unknown }) => id) : []

  expect(ids[0]).toBe('a')
  expect(new Set(ids).size).toBe(rows.length)
  expect(ids.every((id) => typeof id === 'string' && id !== '')).toBe(true)
})

test('the preview matches edited rows to stored ones by id, not by place', () => {
  const fields: SectionDefinition['fields'] = [
    { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text', localized: true }] },
  ]
  const stored = {
    items: [
      { id: 'a', title: { en: 'Design', es: 'Diseño' } },
      { id: 'b', title: { en: 'Build', es: 'Desarrollo' } },
    ],
  }
  const edited = {
    items: [
      { id: 'b', title: 'Desarrollo' },
      { id: 'new', title: null },
      { id: 'a', title: 'Diseño' },
    ],
  }

  expect(setLocaleData(fields, stored, edited, 'es', localization)).toEqual({
    items: [
      { id: 'b', title: { en: 'Build', es: 'Desarrollo' } },
      { id: 'new', title: { es: null } },
      { id: 'a', title: { en: 'Design', es: 'Diseño' } },
    ],
  })
})

const titleField = { name: 'title', type: 'text' as const, localized: true }

test.each([
  ['is missing', {}],
  ['is null', { en: null }],
])('content written in another language only is kept when the default one %s', (_, missing) => {
  const fields: SectionDefinition['fields'] = [
    { name: 'intro', type: 'group', fields: [titleField, { name: 'phone', type: 'text' }] },
    { name: 'items', type: 'array', fields: [titleField] },
  ]
  const hero = readFields(
    fields,
    {
      intro: { ...missing, es: { phone: '123', title: 'Hola' } },
      items: { ...missing, es: [{ id: 'a', title: 'Diseño' }] },
    },
    'es',
  )

  expect(hero).toEqual({
    intro: { phone: '123', title: 'Hola' },
    items: [{ id: 'a', title: 'Diseño' }],
  })
})

test('a list that is empty in the default language keeps the rows of another one', () => {
  const fields: SectionDefinition['fields'] = [
    { name: 'items', type: 'array', fields: [titleField] },
  ]

  expect(
    readFields(fields, { items: { en: [], es: [{ id: 'a', title: 'Diseño' }] } }, 'es')?.items,
  ).toEqual([{ id: 'a', title: 'Diseño' }])
})

test.each([[''], [null], ['a']])(
  'rows whose ids are all %j are matched to their translations by place',
  (id) => {
    const fields: SectionDefinition['fields'] = [
      { name: 'items', type: 'array', fields: [titleField] },
    ]
    const rows = (...titles: string[]) => titles.map((title) => ({ id, title }))

    expect(
      readFields(fields, { items: { en: rows('A', 'B'), es: rows('X', 'Y') } }, 'es')?.items,
    ).toMatchObject([{ title: 'X' }, { title: 'Y' }])
  },
)

test('a group whose fields were all renamed keeps what is stored under the old names', () => {
  const banner = { cta: { label: 'Buy' } }
  const fields: SectionDefinition['fields'] = [
    {
      name: 'banner',
      type: 'group',
      fields: [{ name: 'link', type: 'group', fields: [{ name: 'label', type: 'text' }] }],
    },
  ]

  expect(readFields(fields, { banner }, 'en')?.banner).toMatchObject(banner)
})

test('json inside a list keeps its translations when the list becomes localized', () => {
  const fields: SectionDefinition['fields'] = [
    { name: 'items', type: 'array', fields: [{ name: 'data', type: 'json' }], localized: true },
  ]
  const items = [{ id: 'a', data: { en: { x: 1 }, es: { x: 2 } } }]

  expect(readFields(fields, { items }, 'es')?.items).toEqual([{ id: 'a', data: { x: 2 } }])
})

test('a form starts a localized field in a missing group without a value of its own', () => {
  const card: SectionDefinition['fields'][number] = {
    name: 'card',
    type: 'group',
    fields: [
      titleField,
      { name: 'featured', type: 'checkbox', localized: true },
      { name: 'tags', type: 'array', fields: [{ name: 'tag', type: 'text' }], localized: true },
    ],
  }
  const own = { locale: 'es', localization, ownValues: true }

  expect(flattenData([card], {}, own)).toEqual(flattenData([card], { card: {} }, own))
})
