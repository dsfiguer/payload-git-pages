/** Saving one language, and what it does to the values that language inherits. */

import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages, type SectionDefinition } from '@dsfiguer/payload-git-pages'
import { loadPage } from '@dsfiguer/payload-git-pages/server'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'

import { formValues } from '../src/admin/formValues.js'
import { flattenDocument } from '../src/shared/content.js'
import type { SiteDocument } from '../src/types.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'translations-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')

const localization = { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] }
const page = { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }

const hero: SectionDefinition = {
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', localized: true },
    { name: 'tags', type: 'text', hasMany: true, localized: true },
    { name: 'tone', type: 'text', defaultValue: 'calm', localized: true },
    { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text' }], localized: true },
    {
      name: 'body',
      type: 'blocks',
      blocks: [{ slug: 'quote', fields: [{ name: 'title', type: 'text' }] }],
      localized: true,
    },
    { name: 'open', type: 'checkbox', localized: true },
    { name: 'pinned', type: 'checkbox', defaultValue: true, localized: true },
    { name: 'code', type: 'code', localized: true },
    { name: 'email', type: 'email', localized: true },
    {
      name: 'contact',
      type: 'group',
      fields: [
        { name: 'phone', type: 'text' },
        { name: 'hours', type: 'array', fields: [{ name: 'day', type: 'text' }] },
      ],
      localized: true,
    },
    {
      name: 'action',
      type: 'group',
      fields: [
        { name: 'label', type: 'text' },
        {
          name: 'side',
          type: 'select',
          defaultValue: 'left',
          options: ['left', 'right'],
          required: true,
        },
      ],
      localized: true,
    },
    {
      name: 'rows',
      type: 'array',
      fields: [{ name: 'tags', type: 'text', hasMany: true, localized: true }],
    },
  ],
  label: 'Hero',
}

const english = {
  action: { label: 'Call', side: 'right' },
  body: [{ id: 'quote', blockType: 'quote', title: 'Quote' }],
  code: 'const a = 1',
  contact: { hours: [{ id: 'monday', day: 'Monday' }], phone: '123' },
  email: 'office@example.com',
  heading: 'Welcome',
  items: [{ id: 'first', title: 'First' }],
  open: true,
  pinned: false,
  tags: ['one', 'two'],
  tone: 'loud',
}
const englishRows = [{ id: 'row', tags: ['three'] }]

const config = buildConfig({
  db: databaseAdapter(),
  localization,
  plugins: [gitPages({ pages: [page], rootDir, sections: [hero] })],
  secret: 'test-secret',
  telemetry: false,
})

let payload: Payload
let token: string

const send = async (route: string, body?: unknown): Promise<Record<string, unknown>> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: { Authorization: `JWT ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? { method: 'GET' } : { body: JSON.stringify(body), method: 'POST' }),
    }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return (await response.json()) as Record<string, unknown>
}

/** Opens the page in Spanish as the editor does, changes some values and publishes it. */
const publishSpanish = async (changes: Record<string, unknown>): Promise<void> => {
  const document: SiteDocument = { ...page, kind: 'page' }
  const opened = flattenDocument(
    document,
    [hero],
    JSON.parse(await fs.readFile(liveFile, 'utf8')),
    { locale: 'es', localization, ownValues: true },
  )
  const { draftSha, sha } = await send('/pages/home?locale=es')
  const saved = await send('/pages/home/publish', {
    data: {
      sections: { hero: { ...formValues(hero.fields, opened.sections.hero ?? {}), ...changes } },
      seo: {},
    },
    expectedDraftSha: draftSha,
    expectedSha: sha,
    locale: 'es',
    note: '',
  })
  expect(saved).toMatchObject({ saved: true })
}

const loadHero = async (locale: string) =>
  (await loadPage({ locale, payload, slug: 'home' }))?.content.sections.hero

const writeHero = async (stored: Record<string, unknown>): Promise<void> => {
  await fs.mkdir(path.dirname(liveFile), { recursive: true })
  await fs.writeFile(liveFile, JSON.stringify({ sections: { hero: stored }, seo: {} }))
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  token = (await payload.login({ collection: 'users', data: devUser })).token ?? ''
})

beforeEach(async () => {
  await fs.rm(rootDir, { force: true, recursive: true })
  await writeHero({
    ...Object.fromEntries(Object.entries(english).map(([name, value]) => [name, { en: value }])),
    rows: englishRows.map((row) => ({ ...row, tags: { en: row.tags } })),
  })
})

afterAll(async () => {
  await payload.destroy()
})

test('saving a translation keeps every value it inherits', async () => {
  await publishSpanish({ heading: 'Hola' })

  expect(await loadHero('es')).toEqual({ ...english, heading: 'Hola', rows: englishRows })
  expect(await loadHero('en')).toEqual({ ...english, rows: englishRows })
})

test('a translation can still be emptied on purpose', async () => {
  const emptied = {
    contact: { hours: [], phone: '' },
    items: [],
    open: false,
    tags: [],
  }

  await publishSpanish(emptied)

  expect(await loadHero('es')).toMatchObject(emptied)
  expect(await loadHero('en')).toEqual({ ...english, rows: englishRows })
})

test('a value no language has reaches the site as an empty one, not null', async () => {
  await writeHero({})

  await publishSpanish({ heading: 'Hola' })

  expect(await loadHero('es')).toEqual({
    action: { label: '', side: 'left' },
    body: [],
    code: '',
    contact: { hours: [], phone: '' },
    email: '',
    heading: 'Hola',
    items: [],
    open: false,
    pinned: true,
    rows: [],
    tags: [],
    tone: 'calm',
  })
})

test('a localized group stored as null, or with its text cleared, is inherited', async () => {
  const contact = { en: english.contact }
  await writeHero({ contact: { ...contact, es: null } })
  expect(await loadHero('es')).toMatchObject({ contact: english.contact })

  await publishSpanish({ contact: { hours: null, phone: '' } })
  expect(await loadHero('es')).toMatchObject({ contact: english.contact })
})

test('editing one field of an inherited group gives the others their defaults', async () => {
  await publishSpanish({ action: { label: 'Llamar', side: null } })

  expect(await loadHero('es')).toMatchObject({ action: { label: 'Llamar', side: 'left' } })
  expect(await loadHero('en')).toMatchObject({ action: english.action })
})
