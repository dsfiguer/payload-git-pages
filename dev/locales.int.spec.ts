import { imageField } from '@dsfiguer/payload-git-pages'
import { getPage } from '@dsfiguer/payload-git-pages/site'
import { expect, test } from 'vitest'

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
