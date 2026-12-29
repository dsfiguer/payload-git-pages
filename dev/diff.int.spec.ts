import { expect, test } from 'vitest'

import { diffPage, type ItemChange } from '../src/shared/diff.js'
import type { SectionShape } from '../src/shared/fields.js'
import type { StoredContent } from '../src/types.js'

const page = {
  kind: 'page' as const,
  label: 'Home',
  sections: [{ id: 'hero', type: 'hero' }],
  slug: 'home',
}
const shapes: SectionShape[] = [
  {
    slug: 'hero',
    fields: [{ name: 'items', type: 'array', fields: [{ name: 'title', type: 'text' }] }],
    label: 'Hero',
  },
]

const content = (items: unknown[]): StoredContent => ({ sections: { hero: { items } } })

const rows = (...ids: string[]) => ids.map((id) => ({ id, title: id }))

const itemsBetween = (before: unknown[], after: unknown[]): ItemChange[] => {
  const [section] = diffPage(page, shapes, content(before), content(after), {
    language: { language: 'en' },
    localization: false,
    t: (key) => key,
  })
  const [list] = section?.changes ?? []
  return list?.kind === 'array' ? list.items : []
}

const summary = (items: ItemChange[]) => items.map(({ from, index, status }) => [status, index, from])

test('a row added at the top is the only one listed', () => {
  expect(summary(itemsBetween(rows('a', 'b'), rows('new', 'a', 'b')))).toEqual([
    ['added', 0, undefined],
  ])
})

test('a removed row is listed at its old place, before what took it', () => {
  expect(summary(itemsBetween(rows('a', 'b'), rows('b')))).toEqual([['removed', 0, undefined]])
  expect(summary(itemsBetween(rows('a', 'b'), rows('new', 'b')))).toEqual([
    ['removed', 0, undefined],
    ['added', 0, undefined],
  ])
})

test('a moved row is listed with its old place, and only it', () => {
  expect(summary(itemsBetween(rows('a', 'b', 'c'), rows('c', 'a', 'b')))).toEqual([['moved', 0, 2]])
})

test('a row moved and edited lists the edit and its old place', () => {
  const items = itemsBetween(rows('a', 'b', 'c'), [
    { id: 'c', title: 'C' },
    ...rows('a', 'b'),
  ])

  expect(summary(items)).toEqual([['changed', 0, 2]])
  expect(items[0]?.changes).toMatchObject([{ after: 'C', before: 'c' }])
})

test('rows without ids are compared by their place', () => {
  const items = itemsBetween(
    [{ title: 'a' }, { title: 'b' }],
    [{ title: 'a' }, { title: 'B' }, { title: 'c' }],
  )

  expect(summary(items)).toEqual([
    ['changed', 1, undefined],
    ['added', 2, undefined],
  ])
})
