import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages, linkField } from '@dsfiguer/payload-git-pages'
import { BlocksFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'int-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')
const draftFile = path.join(rootDir, 'content/pages/_drafts/home.json')
const scheduleSecret = 'integration-schedule-secret'

let refused: string[] = []
let refusedKinds: string[] = []

const config = buildConfig({
  db: databaseAdapter(),
  i18n: { supportedLanguages: { en, es } },
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    gitPages({
      access: ({ action, kind }) => !refused.includes(action) && !refusedKinds.includes(kind),
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir,
      schedule: { secret: scheduleSecret },
      sections: [
        {
          slug: 'hero',
          fields: [
            {
              name: 'heading',
              type: 'text',
              label: { en: 'Main heading', es: 'Titular' },
              localized: true,
              required: true,
            },
            {
              name: 'items',
              type: 'array',
              fields: [{ name: 'title', type: 'text', localized: true }],
            },
            linkField({ name: 'link' }),
            { name: 'tags', type: 'text', hasMany: true },
            {
              name: 'panels',
              type: 'blocks',
              blocks: [{ slug: 'quote', fields: [{ name: 'quote', type: 'text' }] }],
            },
            { name: 'year', type: 'text' },
            {
              name: 'motto',
              type: 'text',
              label: ({ i18n }) => (i18n.language === 'es' ? 'Lema' : 'Our motto'),
              maxLength: 5,
            },
            {
              name: 'body',
              type: 'richText',
              editor: lexicalEditor({
                features: [
                  BlocksFeature({
                    blocks: [{ slug: 'cta', fields: [linkField({ name: 'link' })] }],
                  }),
                ],
              }),
            },
            {
              name: 'hidden',
              type: 'group',
              admin: { condition: () => false },
              fields: [linkField({ name: 'link' })],
            },
          ],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: 'test-secret',
  sharp,
})

let payload: Payload
let token: string

type Answer = { body: Record<string, unknown>; status: number }

const send = async (route: string, init: RequestInit): Promise<Answer> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, init),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return { body: (await response.json()) as Record<string, unknown>, status: response.status }
}

const request = (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  authorization = `JWT ${token}`,
): Promise<Answer> =>
  send(route, {
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })

/** A POST whose `Content-Type` is `contentType`, or that has none. */
const postAs = (
  contentType: null | string,
  route: string,
  body: Uint8Array<ArrayBuffer>,
): Promise<Answer> =>
  send(route, {
    body,
    headers: {
      Authorization: `JWT ${token}`,
      ...(contentType ? { 'Content-Type': contentType } : {}),
    },
    method: 'POST',
  })

const solidImage = async (width: number, height: number): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(
    await sharp({ create: { background: '#336699', channels: 3, height, width } })
      .png()
      .toBuffer(),
  )

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await fs.readFile(file, 'utf8'))

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  )

const git = (...args: string[]): Buffer => execFileSync('git', ['-C', rootDir, ...args])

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
  refusedKinds = []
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

test.each([
  ['a label per language', { heading: '' }, 'Hero → Titular'],
  ['a label function', { heading: 'Hi', motto: 'Too long' }, 'Hero → Lema'],
])('a refused publish names a field with %s in Spanish', async (_, hero, name) => {
  const { body } = await send('/pages/home/publish', {
    body: JSON.stringify(await saveBody(hero, { note: '' })),
    headers: {
      'Accept-Language': 'es',
      Authorization: `JWT ${token}`,
      'Content-Type': 'application/json',
    },
    method: 'POST',
  })

  expect(body.message).toContain(name)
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

test.each([
  ['publish', { note: '' }],
  ['schedule', { note: '', publishAt: '2999-01-01T00:00:00.000Z' }],
])('%s needs edit access as well as publish access', async (action, extra) => {
  refused = ['edit']
  const before = await fs.readFile(liveFile, 'utf8')

  const result = await request(
    'POST',
    `/pages/home/${action}`,
    await saveBody({ heading: 'Hi' }, extra),
  )

  expect(result).toMatchObject({ body: { code: 'forbidden' }, status: 403 })
  expect(await fs.readFile(liveFile, 'utf8')).toBe(before)
  expect(await exists(draftFile)).toBe(false)
})

test('unscheduling needs publish access only', async () => {
  await request(
    'POST',
    '/pages/home/schedule',
    await saveBody({ heading: 'Hi' }, { note: '', publishAt: '2999-01-01T00:00:00.000Z' }),
  )
  const { body } = await request('GET', '/pages/home')
  refused = ['edit']

  const result = await request('POST', '/pages/home/unschedule', {
    expectedDraftSha: body.draftSha,
  })

  expect(result).toMatchObject({ body: { draft: { publishAt: null } }, status: 200 })
})

test('the link picker answers a user who may read globals only', async () => {
  refusedKinds = ['page']

  expect(await request('GET', '/link-targets')).toEqual({ body: { targets: [] }, status: 200 })
})

test('a draft refuses a link URL that could run a script', async () => {
  const result = await request(
    'POST',
    '/pages/home/draft',
    await saveBody({ heading: 'Hi', link: { label: 'Go', url: 'javascript:alert(1)' } }),
  )

  expect(result).toMatchObject({
    body: {
      code: 'invalid',
      errors: { 'sections.hero.link.url': 'Enter a full URL or a path starting with /.' },
    },
    status: 400,
  })
  expect(await exists(draftFile)).toBe(false)
})

test('a draft refuses such a link URL inside a rich text block', async () => {
  const block = {
    fields: { id: 'cta', blockName: '', blockType: 'cta', link: { url: 'javascript:alert(1)' } },
    format: '',
    type: 'block',
    version: 2,
  }
  const root = {
    children: [block],
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  }

  const result = await request(
    'POST',
    '/pages/home/draft',
    await saveBody({ body: { root }, heading: 'Hi' }),
  )

  expect(result).toMatchObject({ body: { code: 'invalid' }, status: 400 })
  expect(await exists(draftFile)).toBe(false)
})

test('a half-typed link URL saves as a draft but does not publish', async () => {
  const hero = { heading: 'Hi', link: { label: 'Go', url: 'example.com' } }

  const published = await request('POST', '/pages/home/publish', await saveBody(hero, { note: '' }))
  expect(published.status).toBe(400)
  expect(Object.keys(published.body.errors ?? {})).toEqual(['sections.hero.link.url'])
  expect((await request('POST', '/pages/home/draft', await saveBody(hero))).status).toBe(200)
})

test('a link in a hidden field does not block publishing', async () => {
  const hero = { heading: 'Hi', hidden: { link: { label: 'Go', url: 'example.com' } } }

  const result = await request('POST', '/pages/home/publish', await saveBody(hero, { note: '' }))

  expect(result.status).toBe(200)
})

test('a number written by hand in a text field does not block publishing', async () => {
  const result = await request(
    'POST',
    '/pages/home/publish',
    await saveBody({ heading: 'Hi', year: 2024 }, { note: '' }),
  )

  expect(result.status).toBe(200)
})

test('a draft keeps a link without a URL', async () => {
  const result = await request(
    'POST',
    '/pages/home/draft',
    await saveBody({ heading: 'Hi', link: { label: 'Go', url: '' } }),
  )

  expect(result.status).toBe(200)
})

test('a draft refuses values of the wrong shape', async () => {
  const result = await request(
    'POST',
    '/pages/home/draft',
    await saveBody({
      heading: { nested: true },
      panels: [{ blockType: 'unknown', quote: { nested: true } }],
      tags: ['ok', { nested: true }],
    }),
  )

  expect(result).toMatchObject({ body: { code: 'invalid' }, status: 400 })
  expect(Object.keys(result.body.errors ?? {})).toEqual([
    'sections.hero.heading',
    'sections.hero.tags',
    'sections.hero.panels.0',
  ])
})

test('a draft keeps lists of text and known blocks', async () => {
  const hero = {
    heading: 'Hi',
    panels: [{ id: 'first', blockType: 'quote', quote: 'Yes' }],
    tags: ['one', 'two'],
  }

  expect((await request('POST', '/pages/home/draft', await saveBody(hero))).status).toBe(200)
  expect(await readJson(draftFile)).toMatchObject({
    content: { sections: { hero: { panels: hero.panels, tags: hero.tags } } },
  })
})

test.each([null, 'text/plain', 'application/x-www-form-urlencoded'])(
  'a JSON body sent as %s is refused',
  async (contentType) => {
    const body = new TextEncoder().encode(JSON.stringify(await saveBody({ heading: 'Hi' })))

    const result = await postAs(contentType, '/pages/home/draft', body)

    expect(result).toMatchObject({ body: { code: 'bad-request' }, status: 400 })
    expect(await exists(draftFile)).toBe(false)
  },
)

test('an upload must be sent as an image', async () => {
  const image = await solidImage(20, 10)

  expect(await postAs('text/plain', '/media', image)).toMatchObject({
    body: { code: 'bad-image' },
    status: 400,
  })
  expect(await postAs(null, '/media', image)).toMatchObject({
    body: { code: 'bad-image' },
    status: 400,
  })
  expect(await postAs('image/png', '/media', image)).toMatchObject({
    body: { height: 10, width: 20 },
    status: 200,
  })
})

test('an image with too many pixels is refused', async () => {
  const result = await postAs('image/png', '/media', await solidImage(8001, 8000))

  expect(result).toMatchObject({
    body: { code: 'too-many-pixels', message: 'Images can be at most 64 megapixels.' },
    status: 413,
  })
})

test('pages load when git refuses the site folder, without a guess about commits', async () => {
  git('init', '-q')
  git('add', '.')
  git(
    '-c',
    'user.name=Test',
    '-c',
    'user.email=test@example.test',
    'commit',
    '-q',
    '-m',
    'Add home',
  )
  // Git's own switch for the "dubious ownership" refusal of a folder that another user owns.
  vi.stubEnv('GIT_TEST_ASSUME_DIFFERENT_OWNER', '1')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })

  expect(await request('GET', '/pages')).toMatchObject({
    body: { pages: [{ slug: 'home', status: 'published' }] },
    status: 200,
  })
  expect(await request('GET', '/pages/home')).toMatchObject({
    body: { uncommitted: false, updatedAt: expect.any(String) },
    status: 200,
  })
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
