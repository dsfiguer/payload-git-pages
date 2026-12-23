/** The order of a page's sections: what is stored, and what the site shows. */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages } from '@dsfiguer/payload-git-pages'
import { loadGlobal, loadPage } from '@dsfiguer/payload-git-pages/server'
import { getPage } from '@dsfiguer/payload-git-pages/site'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'order-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')
const scheduleSecret = 'order-schedule-secret'

const sections = [
  { slug: 'text', fields: [{ name: 'heading', type: 'text', localized: true }], label: 'Text' },
] satisfies Parameters<typeof gitPages>[0]['sections']

const inCode = [
  { id: 'first', type: 'text' },
  { id: 'second', type: 'text' },
  { id: 'third', type: 'text' },
]
const codeOrder = ['first', 'second', 'third']

const config = buildConfig({
  db: databaseAdapter({ postgresSchema: 'order_spec' }),
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    gitPages({
      globals: [{ slug: 'footer', label: 'Footer', reorder: false, sections: inCode }],
      pages: [
        { slug: 'home', label: 'Home', sections: inCode },
        { slug: 'fixed', label: 'Fixed', reorder: false, sections: inCode },
      ],
      rootDir,
      schedule: { secret: scheduleSecret },
      sections,
    }),
  ],
  secret: 'test-secret',
  telemetry: false,
})

let payload: Payload
let token: string

const send = async (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  authorization = `JWT ${token}`,
): Promise<Record<string, unknown>> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  })
  expect(response.status).toBe(200)
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return (await response.json()) as Record<string, unknown>
}

/** Posts to the document at `route` as the editor does, on top of what is stored now. */
const post = async (
  route: string,
  action: 'draft' | 'publish' | 'schedule',
  {
    heading,
    locale = 'en',
    order,
    ...extra
  }: {
    from?: string
    heading?: string
    locale?: string
    note?: string
    order?: string[]
    publishAt?: string
  },
): Promise<void> => {
  const { draftSha, sha } = await send('GET', route)
  await send('POST', `${route}/${action}`, {
    data: {
      order,
      sections: heading === undefined ? {} : { first: { heading } },
      ...(route.startsWith('/pages/') ? { seo: {} } : {}),
    },
    expectedDraftSha: draftSha,
    expectedSha: sha,
    locale,
    ...(action === 'draft' ? {} : { note: '' }),
    ...extra,
  })
}

const readJson = async (file: string): Promise<Record<string, unknown>> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the plugin writes a JSON object
  JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>

const writeJson = async (file: string, value: unknown): Promise<void> => {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(value))
}

/** The order the site renders the home page in. */
const siteOrder = async (locale = 'en'): Promise<string[] | undefined> =>
  (await loadPage({ locale, payload, slug: 'home' }))?.content.order

const git = (...args: string[]): Buffer => execFileSync('git', ['-C', rootDir, ...args])

const commit = (message: string): void => {
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.test', 'commit', '-qm', message)
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
})

beforeEach(async () => {
  await fs.rm(rootDir, { force: true, recursive: true })
  await writeJson(liveFile, { sections: { first: { heading: { en: 'Welcome' } } }, seo: {} })
})

afterAll(async () => {
  await payload.destroy()
})

test("moving sections back to the code's order stores no order, and a save in another language keeps the order", async () => {
  const moved = ['third', 'first', 'second']
  await post('/pages/home', 'publish', { order: moved })
  expect((await readJson(liveFile)).order).toEqual(moved)

  await post('/pages/home', 'publish', { heading: 'Hola', locale: 'es', order: moved })
  expect((await readJson(liveFile)).order).toEqual(moved)
  await post('/pages/home', 'publish', { heading: 'Buenas', locale: 'es' })
  expect((await readJson(liveFile)).order).toEqual(moved)
  expect(await siteOrder('es')).toEqual(moved)

  await post('/pages/home', 'publish', { order: codeOrder })
  expect(await readJson(liveFile)).not.toHaveProperty('order')
  expect(await siteOrder()).toEqual(codeOrder)
})

test('a scheduled draft and a restored version bring their order', async () => {
  git('init', '-q')
  commit('Code order')
  const scheduledOrder = ['second', 'third', 'first']
  const publishAt = new Date(Date.now() + 60 * 60 * 1000)
  await post('/pages/home', 'schedule', {
    order: scheduledOrder,
    publishAt: publishAt.toISOString(),
  })
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  runtime.clock = () => publishAt
  try {
    await send('POST', '/publish-due', {}, `Bearer ${scheduleSecret}`)
  } finally {
    runtime.clock = clock
  }
  expect((await readJson(liveFile)).order).toEqual(scheduledOrder)
  expect(await siteOrder()).toEqual(scheduledOrder)
  commit('Scheduled order')

  await post('/pages/home', 'publish', { order: ['third', 'second', 'first'] })
  commit('Another order')

  // newest first: another, scheduled, code
  const { versions } = await send('GET', '/pages/home/versions')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the versions endpoint's shape
  const [, scheduled] = versions as { id: string }[]
  const from = scheduled?.id ?? ''
  const version = await send('GET', `/pages/home/versions/${from}`)
  expect(version).toMatchObject({ content: { order: scheduledOrder } })

  // Without an order of its own, the post keeps the one of the version it restores.
  await post('/pages/home', 'publish', { from })
  expect((await readJson(liveFile)).order).toEqual(scheduledOrder)
  expect(await siteOrder()).toEqual(scheduledOrder)
})

test('a section added in code later shows after the one it follows; removed ids are skipped', () => {
  const page = {
    slug: 'home',
    label: 'Home',
    sections: ['start', 'first', 'second', 'added', 'third'].map((id) => ({ id, type: 'text' })),
  }

  const { order } = getPage(page, sections, {
    order: ['third', 'removed', 'second', 'first'],
    sections: {},
  })

  expect(order).toEqual(['start', 'third', 'second', 'added', 'first'])
})

test.each([
  ['page', '/pages/fixed', 'content/pages/fixed.json'],
  ['global', '/globals/footer', 'content/globals/footer.json'],
])(
  'reorder: false ignores a stored order and a posted one, and keeps it in the file (%s)',
  async (kind, route, relative) => {
    const file = path.join(rootDir, relative)
    const stored = ['third', 'first', 'second']
    await writeJson(file, { order: stored, sections: {} })
    const shown = async () =>
      kind === 'page'
        ? (await loadPage({ payload, slug: 'fixed' }))?.content.order
        : (await loadGlobal({ payload, slug: 'footer' }))?.content.order
    expect(await shown()).toEqual(codeOrder)

    await post(route, 'publish', { heading: 'Changed', order: ['second', 'third', 'first'] })

    expect(await readJson(file)).toMatchObject({
      order: stored,
      sections: { first: { heading: { en: 'Changed' } } },
    })
    expect(await shown()).toEqual(codeOrder)
  },
)
