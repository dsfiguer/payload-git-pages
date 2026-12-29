import { expect, test } from 'vitest'

import type { FieldShape } from '../src/shared/fields.js'
import { convertLocalized, setLocaleData } from '../src/shared/locales.js'
import { keepUnknownData } from '../src/shared/unknownData.js'

const localization = {
  defaultLocale: 'en',
  fallback: true,
  localeCodes: ['en', 'es'],
  locales: [{ code: 'en' }, { code: 'es' }],
}
const quotes: FieldShape = {
  name: 'quotes',
  type: 'blocks',
  blocks: [{ slug: 'quote', fields: [{ name: 'text', type: 'text' }] }],
}
const gone = (id?: string) => ({ blockType: 'gone', ...(id ? { id } : {}) })
const quote = { blockType: 'quote', id: 'q', text: 'One' }

const keep = (fields: FieldShape[], stored: object, merged: object) =>
  keepUnknownData(fields, { ...stored }, { ...merged }, localization)

test('rows of a removed type are not doubled in a language the save carries over whole', () => {
  const fields = [{ ...quotes, localized: true }]
  const stored = { quotes: { en: [quote], es: [gone('a'), quote, gone('b')] } }
  const merged = { quotes: { en: [quote], es: [gone('a'), quote, gone('b')] } }

  expect(keep(fields, stored, merged)).toEqual(stored)
})

test('rows of a removed type without ids keep their order', () => {
  const stored = {
    quotes: [{ ...gone(), n: 1 }, quote, { ...gone(), n: 2 }, { ...gone(), n: 3 }],
  }

  expect(keep([quotes], stored, { quotes: [quote] })).toEqual(stored)
})

const link: FieldShape = {
  name: 'link',
  type: 'group',
  fields: [
    { name: 'label', type: 'text', defaultValue: 'More' },
    { name: 'items', type: 'array', defaultValue: [{}], fields: [{ name: 'n', type: 'text' }] },
  ],
}

test.each([
  ['as the form starts it', { label: 'More', items: [{ id: 'new' }] }],
  ['by language', { label: { en: 'More' }, items: [{ id: 'new' }] }],
])('a group over stored text that holds only defaults, %s, keeps the text', (_, posted) => {
  expect(keep([link], { link: 'Call us' }, { link: posted })).toEqual({ link: 'Call us' })
})

test('text where a group is now, inside a list that became localized, is not emptied', () => {
  const fields: FieldShape[] = [
    {
      name: 'rows',
      type: 'array',
      localized: true,
      fields: [{ name: 'link', type: 'group', fields: [{ name: 'label', type: 'text' }] }],
    },
  ]

  const read = convertLocalized(fields, { rows: [{ id: 'a', link: 'Call us' }] }, localization)

  expect(read).toEqual({ rows: { en: [{ id: 'a', link: 'Call us' }] } })
})

test('the preview reads a group typed over stored text in another language', () => {
  const fields: FieldShape[] = [
    { name: 'link', type: 'group', localized: true, fields: [{ name: 'label', type: 'text' }] },
  ]

  expect(
    setLocaleData(fields, { link: 'Call us' }, { link: { label: 'Llama' } }, 'es', localization),
  ).toEqual({ link: { es: { label: 'Llama' } } })
})
