/** Payload documents that sections point at: who sees them, and what the page file stores. */

import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages } from '@dsfiguer/payload-git-pages'
import { loadPage } from '@dsfiguer/payload-git-pages/server'
import {
  buildConfig,
  type CollectionSlug,
  type Field,
  getPayload,
  handleEndpoints,
  type Payload,
} from 'payload'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'

import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'documents-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')

const title: Field = { name: 'title', type: 'text' }

// The generated types know only the dev app's collections.
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const [articles, memos] = ['articles', 'memos'] as unknown as [CollectionSlug, CollectionSlug]

const config = buildConfig({
  collections: [
    { slug: 'articles', access: { read: () => true }, fields: [title] },
    { slug: 'memos', access: { read: ({ req }) => Boolean(req.user) }, fields: [title] },
  ],
  db: databaseAdapter({ postgresSchema: 'documents_spec' }),
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    gitPages({
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir,
      sections: [
        {
          slug: 'hero',
          fields: [
            { name: 'article', type: 'relationship', relationTo: articles },
            { name: 'memo', type: 'relationship', relationTo: memos },
            { name: 'list', type: 'relationship', hasMany: true, relationTo: articles },
            { name: 'pick', type: 'relationship', relationTo: [articles, memos] },
            {
              name: 'mixed',
              type: 'relationship',
              hasMany: true,
              relationTo: [articles, memos],
            },
            {
              name: 'translated',
              type: 'relationship',
              hasMany: true,
              localized: true,
              relationTo: articles,
            },
            {
              name: 'rows',
              type: 'array',
              fields: [
                {
                  name: 'translated',
                  type: 'relationship',
                  hasMany: true,
                  localized: true,
                  relationTo: articles,
                },
              ],
            },
          ],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: 'test-secret',
  telemetry: false,
})

let payload: Payload
let token: string

const send = async (
  route: string,
  body?: unknown,
  authorization: null | string = `JWT ${token}`,
): Promise<{ body: Record<string, unknown>; status: number }> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: {
        'Content-Type': 'application/json',
        ...(authorization ? { Authorization: authorization } : {}),
      },
      ...(body === undefined ? { method: 'GET' } : { body: JSON.stringify(body), method: 'POST' }),
    }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return { body: (await response.json()) as Record<string, unknown>, status: response.status }
}

/** Saves the home page's section as an editor who just opened it in `locale` would. */
const save = async (
  action: 'draft' | 'publish',
  hero: Record<string, unknown>,
  locale = 'en',
): Promise<void> => {
  const opened = await send(`/pages/home?locale=${locale}`)
  const saved = await send(`/pages/home/${action}`, {
    data: { sections: { hero }, seo: {} },
    expectedDraftSha: opened.body.draftSha,
    expectedSha: opened.body.sha,
    locale,
    note: '',
  })
  expect(saved).toMatchObject({ body: { saved: true }, status: 200 })
}

const create = async (collection: CollectionSlug, name: string) => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- no generated type for `title`
  const document = await payload.create({ collection, data: { title: name } as never })
  return document.id
}

const loadHero = async (args: { draftHeaders?: Headers; locale?: string } = {}) => {
  const loaded = await loadPage({ ...args, payload, slug: 'home' })
  return loaded?.content.sections.hero
}

const readHero = async (): Promise<unknown> => {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the file the plugin wrote
  const file = JSON.parse(await fs.readFile(liveFile, 'utf8')) as {
    sections: { hero: unknown }
  }
  return file.sections.hero
}

const adminHeaders = (): Headers => new Headers({ Authorization: `JWT ${token}` })

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
})

beforeEach(async () => {
  await fs.rm(rootDir, { force: true, recursive: true })
  await fs.mkdir(path.dirname(liveFile), { recursive: true })
  await fs.writeFile(liveFile, JSON.stringify({ sections: { hero: {} }, seo: {} }))
})

afterAll(async () => {
  await payload.destroy()
})

test('a visitor gets public documents and never a private one; a signed-in draft view gets both', async () => {
  const article = await create(articles, 'Public article')
  const memo = await create(memos, 'Private memo')
  const hero = {
    article,
    memo,
    mixed: [
      { relationTo: 'articles', value: article },
      { relationTo: 'memos', value: memo },
    ],
    pick: { relationTo: 'memos', value: memo },
  }
  await save('publish', hero)

  const visitor = await loadHero({ draftHeaders: new Headers() })

  expect(visitor).toMatchObject({
    article: { title: 'Public article' },
    memo: null,
    mixed: [{ relationTo: 'articles', value: { title: 'Public article' } }],
    pick: null,
  })
  expect(JSON.stringify(visitor)).not.toContain('Private memo')
  expect(JSON.stringify(await loadHero())).not.toContain('Private memo')

  await save('draft', { ...hero, list: [article] })

  expect(await loadHero({ draftHeaders: adminHeaders() })).toMatchObject({
    article: { title: 'Public article' },
    list: [{ title: 'Public article' }],
    memo: { title: 'Private memo' },
    mixed: [
      { relationTo: 'articles', value: { title: 'Public article' } },
      { relationTo: 'memos', value: { title: 'Private memo' } },
    ],
    pick: { relationTo: 'memos', value: { title: 'Private memo' } },
  })
})

test("saving one language keeps another language's document list falling back", async () => {
  const article = await create(articles, 'English article')
  await save('publish', { rows: [{ id: 'first', translated: [article] }], translated: [article] })

  await save(
    'publish',
    {
      article,
      rows: [{ id: 'first', translated: null }],
      translated: null,
    },
    'es',
  )

  expect(await loadHero({ locale: 'es' })).toMatchObject({
    article: { title: 'English article' },
    rows: [{ id: 'first', translated: [{ title: 'English article' }] }],
    translated: [{ title: 'English article' }],
  })
})

test('a page file stores ids and never the document, also for polymorphic and hasMany fields', async () => {
  const article = await create(articles, 'Stored article')
  const memo = await create(memos, 'Stored memo')
  const hero = {
    article,
    list: [article],
    mixed: [
      { relationTo: 'memos', value: memo },
      { relationTo: 'articles', value: article },
    ],
    pick: { relationTo: 'articles', value: article },
  }

  await save('publish', hero)

  expect(await readHero()).toMatchObject(hero)
  expect(await fs.readFile(liveFile, 'utf8')).not.toMatch(/Stored (article|memo)/)
  // The same ids are what the site turns into documents.
  expect(await loadHero()).toMatchObject({ list: [{ title: 'Stored article' }] })
})

test('a deleted document becomes null, or leaves its list', async () => {
  const kept = await create(articles, 'Kept article')
  const gone = await create(articles, 'Deleted article')
  const both = [
    { relationTo: 'articles', value: gone },
    { relationTo: 'articles', value: kept },
  ]
  await save('publish', {
    article: gone,
    list: [gone, kept],
    mixed: both,
    pick: { relationTo: 'articles', value: gone },
  })

  await payload.delete({ id: gone, collection: articles })

  const hero = await loadHero()
  expect(hero).toMatchObject({ article: null, pick: null })
  expect(hero?.list).toEqual([expect.objectContaining({ title: 'Kept article' })])
  expect(hero?.mixed).toEqual([
    { relationTo: 'articles', value: expect.objectContaining({ title: 'Kept article' }) },
  ])
})

const askDocuments = (references: Record<string, unknown>, authorization?: null) =>
  send('/documents', { locale: 'en', references }, authorization)

test('the documents endpoint names the documents a visitor cannot see', async () => {
  const article = await create(articles, 'Public article')
  const memo = await create(memos, 'Private memo')

  expect(await askDocuments({ articles: [article], memos: [memo] })).toMatchObject({
    body: {
      documents: {
        articles: { [String(article)]: { title: 'Public article' } },
        memos: { [String(memo)]: { title: 'Private memo' } },
      },
      notPublic: { memos: [memo] },
    },
    status: 200,
  })
  const onlyPublic = await askDocuments({ articles: [article] })
  expect(onlyPublic.body.notPublic).toEqual({})
})

test('the documents endpoint refuses visitors, other collections and more than 200 ids', async () => {
  // Ids of the database's own type, so the accepted request reaches the query.
  const ids = Array.from({ length: 201 }, (_, index) =>
    payload.db.defaultIDType === 'number' ? 100_000 + index : index.toString(16).padStart(24, '0'),
  )
  expect((await askDocuments({ articles: ids.slice(0, 200) })).status).toBe(200)
  expect(await askDocuments({ articles: ids.slice(0, 1) }, null)).toMatchObject({ status: 401 })
  expect(await askDocuments({ users: ids.slice(0, 1) })).toMatchObject({
    body: { code: 'bad-request' },
    status: 400,
  })
  expect(await askDocuments({ articles: ids })).toMatchObject({
    body: { code: 'bad-request' },
    status: 400,
  })
  // The limit counts the ids of all collections together.
  expect(await askDocuments({ articles: ids.slice(0, 200), memos: ids.slice(200) })).toMatchObject({
    status: 400,
  })
})
