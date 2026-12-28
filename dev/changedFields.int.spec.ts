import { expect, test } from 'vitest'

import { changedFields } from '../src/shared/changedFields.js'
import type { SectionShape } from '../src/shared/fields.js'
import type { StoredContent } from '../src/types.js'

const page = {
  kind: 'page' as const,
  label: 'Home',
  sections: [
    { id: 'hero', type: 'hero' },
    { id: 'note', type: 'hero' },
  ],
  slug: 'home',
}
const shapes: SectionShape[] = [
  {
    slug: 'hero',
    label: 'Hero',
    fields: [
      { name: 'heading', type: 'text' },
      { name: 'text', type: 'richText' },
      { name: 'show', type: 'checkbox' },
      { name: 'link', type: 'group', fields: [{ name: 'url', type: 'text' }] },
      { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text' }] },
    ],
  },
]

const content = (hero: Record<string, unknown>, seoTitle = 'Home'): StoredContent => ({
  sections: { hero, note: { heading: 'Note' } },
  seo: { title: seoTitle },
})

const rows = (...titles: string[]) => titles.map((title) => ({ id: title, title }))
const changes = (published: StoredContent, current: StoredContent) =>
  changedFields(page, shapes, published, current)

test('nothing is changed between equal content, however an empty value is written', () => {
  expect(
    changes(
      content({ heading: 'A', items: [] }),
      content({ heading: 'A', items: null, link: { url: '' }, show: false, text: null }),
    ),
  ).toEqual({ fields: [], rows: [], sections: [] })
})

test('names each changed field by its path, and its section', () => {
  const published = content({ heading: 'A', link: { url: '/a' } })

  expect(changes(published, content({ heading: 'B', link: { url: '/b' } }, 'New'))).toEqual({
    fields: ['sections.hero.heading', 'sections.hero.link.url', 'seo.title'],
    rows: [],
    sections: ['hero', 'seo'],
  })
})

test('sees a change of formatting alone in rich text', () => {
  const rich = (format: number) => ({ root: { children: [{ format, text: 'Hi' }] } })

  expect(changes(content({ text: rich(0) }), content({ text: rich(1) })).fields).toEqual([
    'sections.hero.text',
  ])
})

test('matches list items by id, so adding one at the top marks only that one', () => {
  expect(
    changes(content({ items: rows('a', 'b') }), content({ items: rows('new', 'a', 'b') })),
  ).toEqual({ fields: [], rows: ['sections.hero.items.0'], sections: ['hero'] })
})

test('marks the list when an item was removed or moved', () => {
  const published = content({ items: rows('a', 'b') })

  expect(changes(published, content({ items: rows('b') })).fields).toEqual(['sections.hero.items'])
  expect(changes(published, content({ items: rows('b', 'a') })).fields).toEqual([
    'sections.hero.items',
  ])
})

test('marks a changed field inside a list item at its current position', () => {
  const current = content({ items: [{ id: 'new' }, { id: 'a', title: 'A2' }] })

  expect(changes(content({ items: rows('a') }), current).fields).toEqual([
    'sections.hero.items.1.title',
  ])
})
