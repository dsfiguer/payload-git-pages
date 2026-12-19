import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages, linkField } from '@dsfiguer/payload-git-pages'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'int-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')
const draftFile = path.join(rootDir, 'content/pages/_drafts/home.json')
const scheduleSecret = 'integration-schedule-secret'

let refused: string[] = []

const config = buildConfig({
  db: databaseAdapter(),
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    gitPages({
      access: ({ action }) => !refused.includes(action),
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir,
      schedule: { secret: scheduleSecret },
      sections: [
        {
          slug: 'hero',
          fields: [
            { name: 'heading', type: 'text', localized: true, required: true },
            {
              name: 'items',
              type: 'array',
              fields: [{ name: 'title', type: 'text', localized: true }],
            },
            linkField({ name: 'link' }),
          ],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: 'test-secret',
})

let payload: Payload
let token: string

const request = async (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  authorization = `JWT ${token}`,
): Promise<{ body: Record<string, unknown>; status: number }> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return { body: (await response.json()) as Record<string, unknown>, status: response.status }
}

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await fs.readFile(file, 'utf8'))

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  )

const writeLive = async (hero: Record<string, unknown>): Promise<void> => {
  await fs.mkdir(path.dirname(liveFile), { recursive: true })
  await fs.writeFile(liveFile, JSON.stringify({ sections: { hero }, seo: {} }))
}

/** A save body on top of what is stored now, as an editor who just opened the page sends it. */
const saveBody = async (hero: Record<string, unknown>, extra: Record<string, unknown> = {}) => {
  const { body } = await request('GET', '/pages/home')
  return {
    data: { sections: { hero }, seo: {} },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    locale: 'en',
    ...extra,
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await payload.create({ collection: 'users', data: devUser, overrideAccess: true })
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
})

beforeEach(async () => {
  refused = []
  await fs.rm(rootDir, { force: true, recursive: true })
  await writeLive({ heading: { en: 'Welcome', es: 'Bienvenidos' } })
})

afterAll(async () => {
  await payload.destroy()
})

test('a draft leaves the live page alone and publishing replaces it', async () => {
  const before = await fs.readFile(liveFile, 'utf8')
  const draft = await request('POST', '/pages/home/draft', await saveBody({ heading: 'Draft' }))

  expect(draft).toMatchObject({ body: { saved: true }, status: 200 })
  expect(await fs.readFile(liveFile, 'utf8')).toBe(before)
  expect(await exists(draftFile)).toBe(true)

  const published = await request(
    'POST',
    '/pages/home/publish',
    await saveBody({ heading: 'Published' }, { note: 'New heading' }),
  )

  expect(published).toMatchObject({ body: { saved: true }, status: 200 })
  expect(await readJson(liveFile)).toMatchObject({
    sections: { hero: { heading: { en: 'Published', es: 'Bienvenidos' } } },
  })
  expect(await exists(draftFile)).toBe(false)
})

test('discarding a draft removes it and keeps the live page', async () => {
  await request('POST', '/pages/home/draft', await saveBody({ heading: 'Draft' }))
  const { body } = await request('GET', '/pages/home')
  const discarded = await request('POST', '/pages/home/draft/discard', {
    expectedDraftSha: body.draftSha,
  })

  expect(discarded.status).toBe(200)
  expect(await exists(draftFile)).toBe(false)
  expect(await readJson(liveFile)).toMatchObject({
    sections: { hero: { heading: { en: 'Welcome' } } },
  })
})

test('publishing over a change made since the page was opened answers 409', async () => {
  const stale = await saveBody({ heading: 'Mine' }, { note: '' })
  await writeLive({ heading: { en: 'Theirs' } })

  const result = await request('POST', '/pages/home/publish', stale)

  expect(result).toMatchObject({ body: { code: 'stale' }, status: 409 })
  expect(await readJson(liveFile)).toMatchObject({
    sections: { hero: { heading: { en: 'Theirs' } } },
  })
})

test('required fields block publishing but not a draft', async () => {
  const invalid = await request(
    'POST',
    '/pages/home/publish',
    await saveBody({ heading: '' }, { note: '' }),
  )
  expect(invalid).toMatchObject({ body: { code: 'invalid' }, status: 400 })
  expect(Object.keys(invalid.body.errors ?? {})).toContain('sections.hero.heading')

  const draft = await request('POST', '/pages/home/draft', await saveBody({ heading: '' }))
  expect(draft.status).toBe(200)
})

test('a note over 200 characters is refused', async () => {
  const result = await request(
    'POST',
    '/pages/home/publish',
    await saveBody({ heading: 'Hi' }, { note: 'a'.repeat(201) }),
  )

  expect(result).toMatchObject({
    body: { errors: { note: 'Keep the note under 200 characters.' } },
    status: 400,
  })
})

test('a huge note of nested skip markers is refused without blocking the server', async () => {
  const depth = 15_000
  const note = `${'[skip '.repeat(depth)}ci${'] ci'.repeat(depth - 1)}]`
  const body = await saveBody({ heading: 'Hi' }, { note })
  const start = performance.now()

  const result = await request('POST', '/pages/home/publish', body)

  expect(result).toMatchObject({ body: { code: 'invalid' }, status: 400 })
  expect(performance.now() - start).toBeLessThan(1000)
})

test('saving keeps what is stored for a locale that was removed from the config', async () => {
  await writeLive({
    heading: { en: 'Welcome', es: 'Bienvenidos', fr: 'Bienvenue' },
    items: [
      { id: 'first', title: { en: 'One', fr: 'Un' } },
      { id: 'second', title: { en: 'Two', fr: 'Deux' } },
    ],
  })

  const published = await request(
    'POST',
    '/pages/home/publish',
    await saveBody(
      {
        heading: 'Hello',
        items: [
          { id: 'second', title: 'Two' },
          { id: 'first', title: 'One' },
        ],
      },
      { note: '' },
    ),
  )

  expect(published.status).toBe(200)
  expect(await readJson(liveFile)).toMatchObject({
    sections: {
      hero: {
        heading: { en: 'Hello', es: 'Bienvenidos', fr: 'Bienvenue' },
        items: [
          { id: 'second', title: { en: 'Two', fr: 'Deux' } },
          { id: 'first', title: { en: 'One', fr: 'Un' } },
        ],
      },
    },
  })
})

test('the access option refuses publishing while drafts stay allowed', async () => {
  refused = ['publish']

  const published = await request(
    'POST',
    '/pages/home/publish',
    await saveBody({ heading: 'Hi' }, { note: '' }),
  )
  const draft = await request('POST', '/pages/home/draft', await saveBody({ heading: 'Hi' }))

  expect(published).toMatchObject({ body: { code: 'forbidden' }, status: 403 })
  expect(draft.status).toBe(200)
})

test('requests without a Payload user are refused', async () => {
  expect((await request('GET', '/pages/home', undefined, '')).status).toBe(401)
})

test('publish-due needs the schedule secret', async () => {
  expect((await request('POST', '/publish-due', {}, 'Bearer wrong')).status).toBe(401)
  expect((await request('POST', '/publish-due', {}, `Bearer ${scheduleSecret}`)).status).toBe(200)
})

test('publish-due publishes a scheduled draft once its time has come', async () => {
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  const publishAt = new Date(Date.now() + 60 * 60 * 1000)
  const publishDue = () => request('POST', '/publish-due', {}, `Bearer ${scheduleSecret}`)
  const scheduled = await request(
    'POST',
    '/pages/home/schedule',
    await saveBody({ heading: 'Scheduled' }, { note: '', publishAt: publishAt.toISOString() }),
  )
  expect(scheduled.status).toBe(200)

  await publishDue()
  expect(await readJson(liveFile)).toMatchObject({
    sections: { hero: { heading: { en: 'Welcome' } } },
  })

  runtime.clock = () => publishAt
  try {
    await publishDue()
  } finally {
    runtime.clock = clock
  }
  expect(await readJson(liveFile)).toMatchObject({
    sections: { hero: { heading: { en: 'Scheduled' } } },
  })
  expect(await exists(draftFile)).toBe(false)
})
