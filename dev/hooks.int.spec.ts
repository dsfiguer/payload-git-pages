import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages } from '@dsfiguer/payload-git-pages'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import type { AfterPublishArgs } from '../src/options.js'
import { getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'hooks-site')
const scheduleSecret = 'hooks-schedule-secret'

const reqSeen: boolean[] = []
let afterPublish: (args: AfterPublishArgs) => Promise<void> | void = () => {}
const calls: { kind: string; locales: null | string[]; sha: null | string; slug: string }[] = []

const config = buildConfig({
  db: databaseAdapter(),
  localization: { defaultLocale: 'en', fallback: true, locales: ['en', 'es'] },
  plugins: [
    gitPages({
      globals: [{ slug: 'footer', label: 'Footer', sections: [{ id: 'hero', type: 'hero' }] }],
      hooks: {
        afterPublish: async (args) => {
          calls.push({ kind: args.kind, locales: args.locales, sha: args.sha, slug: args.slug })
          reqSeen.push(args.req.payload === payload)
          await afterPublish(args)
        },
      },
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir,
      schedule: { secret: scheduleSecret },
      sections: [
        {
          slug: 'hero',
          fields: [{ name: 'heading', type: 'text', localized: true, required: true }],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: 'test-secret',
  sharp,
  telemetry: false,
})

let payload: Payload
let token: string

type Answer = { body: Record<string, unknown>; status: number }

const request = async (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  authorization = `JWT ${token}`,
): Promise<Answer> => {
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

const saveBody = async (route: string, heading: string, extra: Record<string, unknown> = {}) => {
  const { body } = await request('GET', route)
  return {
    data: { sections: { hero: { heading } }, seo: {} },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    locale: 'en',
    ...extra,
  }
}

const publish = async (route: string, heading: string, extra: Record<string, unknown> = {}) =>
  request('POST', `${route}/publish`, await saveBody(route, heading, { note: '', ...extra }))

const schedule = async (route: string, heading: string, publishAt: Date) =>
  request(
    'POST',
    `${route}/schedule`,
    await saveBody(route, heading, { note: '', publishAt: publishAt.toISOString() }),
  )

const dueIn = (hours: number): Date => new Date(Date.now() + hours * 60 * 60 * 1000)

const runDue = async (at: Date) => {
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  runtime.clock = () => at
  try {
    return await request('POST', '/publish-due', {}, `Bearer ${scheduleSecret}`)
  } finally {
    runtime.clock = clock
  }
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  token = (await payload.login({ collection: 'users', data: devUser })).token ?? ''
})

beforeEach(async () => {
  calls.length = 0
  reqSeen.length = 0
  afterPublish = () => {}
  await fs.rm(rootDir, { force: true, recursive: true })
  await fs.mkdir(path.join(rootDir, 'content/pages'), { recursive: true })
})

afterAll(async () => {
  await payload.destroy()
})

test.each([
  ['a page', '/pages/home', { kind: 'page', slug: 'home' }],
  ['a global', '/globals/footer', { kind: 'global', slug: 'footer' }],
])(
  'Publish of %s runs hooks.afterPublish once with its kind, slug and locales',
  async (_, route, expected) => {
    const result = await publish(route, 'Hello')

    expect(result).toMatchObject({ body: { saved: true }, status: 200 })
    expect(calls).toEqual([{ ...expected, locales: ['en', 'es'], sha: null }])
    expect(reqSeen).toEqual([true])
  },
)

test('a draft or a schedule does not run hooks.afterPublish', async () => {
  await request('POST', '/pages/home/draft', await saveBody('/pages/home', 'Draft'))
  await schedule('/pages/home', 'Later', dueIn(48))

  expect(calls).toEqual([])
})

test('hooks.afterPublish gets the sha of the commit the storage made', async () => {
  const runtime = getRuntime(payload.config)
  const { storage } = runtime
  runtime.storage = {
    ...storage,
    commit: async (input) => {
      await storage.commit(input)
      return 'commit-sha-1'
    },
  }
  onTestFinished(() => {
    runtime.storage = storage
  })

  await publish('/pages/home', 'Hello')

  expect(calls).toMatchObject([{ sha: 'commit-sha-1', slug: 'home' }])
})

test('publish-due runs hooks.afterPublish once for each document it published, not for a draft it blocks', async () => {
  await publish('/pages/home', 'Welcome')
  await publish('/globals/footer', 'Footer')
  calls.length = 0
  const publishAt = dueIn(1)
  await schedule('/pages/home', 'New home', publishAt)
  await schedule('/globals/footer', 'New footer', publishAt)
  await request('POST', '/pages/home/draft', await saveBody('/pages/home', 'Not due'))
  await schedule('/pages/home', 'New home', publishAt)
  // The live footer changes after it was scheduled, so its draft is blocked.
  const footerFile = path.join(rootDir, 'content/globals/footer.json')
  await fs.writeFile(
    footerFile,
    JSON.stringify({ sections: { hero: { heading: { en: 'Changed outside' } } } }),
  )

  const due = await runDue(publishAt)

  expect(due.body).toMatchObject({ blocked: ['footer'], published: ['home'] })
  expect(calls).toEqual([{ kind: 'page', locales: ['en', 'es'], sha: null, slug: 'home' }])
})

test('publish-due runs hooks.afterPublish for a page and a global it publishes together', async () => {
  const publishAt = dueIn(1)
  await schedule('/pages/home', 'New home', publishAt)
  await schedule('/globals/footer', 'New footer', publishAt)

  const due = await runDue(publishAt)

  expect(due.body).toMatchObject({ published: ['home', 'footer'] })
  expect(calls.map(({ kind, slug }) => `${kind}:${slug}`)).toEqual(['page:home', 'global:footer'])
})

test('a throwing hooks.afterPublish is logged and the publish still succeeds', async () => {
  const logged = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
  onTestFinished(() => {
    logged.mockRestore()
  })
  const failure = new Error('cache is down')
  afterPublish = () => {
    throw failure
  }

  const result = await publish('/pages/home', 'Hello')

  expect(result).toMatchObject({ body: { saved: true }, status: 200 })
  expect(await fs.readFile(path.join(rootDir, 'content/pages/home.json'), 'utf8')).toContain(
    'Hello',
  )
  expect(logged).toHaveBeenCalledWith(
    expect.objectContaining({
      err: failure,
      msg: expect.stringContaining('hooks.afterPublish threw for page "home"'),
    }),
  )
})

test('a throwing hooks.afterPublish does not fail publish-due', async () => {
  const logged = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
  onTestFinished(() => {
    logged.mockRestore()
  })
  afterPublish = () => Promise.reject(new Error('cache is down'))
  const publishAt = dueIn(1)
  await schedule('/pages/home', 'New home', publishAt)

  const due = await runDue(publishAt)

  expect(due).toMatchObject({ body: { published: ['home'] }, status: 200 })
  expect(logged).toHaveBeenCalled()
})

test('a publish that fails never runs hooks.afterPublish', async () => {
  const stale = await saveBody('/pages/home', 'Mine', { note: '' })
  await fs.writeFile(
    path.join(rootDir, 'content/pages/home.json'),
    JSON.stringify({ sections: { hero: { heading: { en: 'Theirs' } } }, seo: {} }),
  )

  const conflict = await request('POST', '/pages/home/publish', stale)
  const invalid = await publish('/pages/home', '')

  expect(conflict.status).toBe(409)
  expect(invalid.status).toBe(400)
  expect(calls).toEqual([])
})

test('a publish whose commit fails never runs hooks.afterPublish', async () => {
  const runtime = getRuntime(payload.config)
  const { storage } = runtime
  runtime.storage = { ...storage, commit: () => Promise.reject(new Error('disk full')) }
  onTestFinished(() => {
    runtime.storage = storage
  })

  const result = await publish('/pages/home', 'Hello')

  expect(result.status).toBeGreaterThanOrEqual(500)
  expect(calls).toEqual([])
})
