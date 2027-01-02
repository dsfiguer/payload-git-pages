/** The loaders a site renders from. */

import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages, type GitPagesOptions } from '@dsfiguer/payload-git-pages'
import { loadPage } from '@dsfiguer/payload-git-pages/server'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import { resolveOptions } from '../src/options.js'
import { createRuntime, getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'load-site')
const liveFile = path.join(rootDir, 'content/pages/home.json')

const scheduleSecret = 'load-schedule-secret'

const options: GitPagesOptions = {
  pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
  rootDir,
  sections: [
    {
      slug: 'hero',
      fields: [{ name: 'heading', type: 'text', defaultValue: 'Default heading' }],
      label: 'Hero',
    },
  ],
}

const config = buildConfig({
  db: databaseAdapter(),
  plugins: [gitPages(options)],
  secret: 'test-secret',
  telemetry: false,
})

const draftFile = path.join(rootDir, 'content/pages/_drafts/home.json')

let payload: Payload
let token: string

const writeLive = async (text: string): Promise<void> => {
  await fs.mkdir(path.dirname(liveFile), { recursive: true })
  await fs.writeFile(liveFile, text)
}

const pageWith = (heading: string): string =>
  JSON.stringify({ sections: { hero: { heading } }, seo: {} })

const heading = async (args: { draftHeaders?: Headers } = {}) => {
  const loaded = await loadPage({ ...args, payload, slug: 'home' })
  return { draftShown: loaded?.draftShown, heading: loaded?.content.sections.hero?.heading }
}

const send = async (route: string, init: RequestInit): Promise<Response> =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, init),
  })

const save = async (action: 'draft' | 'publish', savedHeading: string): Promise<void> => {
  const headers = { Authorization: `JWT ${token}`, 'Content-Type': 'application/json' }
  const opened = await send('/pages/home', { headers, method: 'GET' })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the endpoint answers a JSON object
  const { draftSha, sha } = (await opened.json()) as Record<string, unknown>
  const saved = await send(`/pages/home/${action}`, {
    body: JSON.stringify({
      data: { sections: { hero: { heading: savedHeading } }, seo: {} },
      expectedDraftSha: draftSha,
      expectedSha: sha,
    }),
    headers,
    method: 'POST',
  })
  expect(saved.status).toBe(200)
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
})

beforeEach(async () => {
  await fs.rm(rootDir, { force: true, recursive: true })
  await writeLive(pageWith('Live heading'))
})

afterAll(async () => {
  await payload.destroy()
})

/** Swaps in the runtime of a config with `github` for this test; returns the URLs it requests. */
const withGitHub = (
  github: NonNullable<GitPagesOptions['github']>,
  answer: (url: string) => Response = () =>
    Response.json({ message: 'Not Found' }, { status: 404 }),
): string[] => {
  const requests: string[] = []
  const runtime = getRuntime(payload.config)
  const local = { ...runtime }
  onTestFinished(() => {
    Object.assign(runtime, local)
  })
  Object.assign(
    runtime,
    createRuntime(resolveOptions({ ...options, github, schedule: { secret: scheduleSecret } }), {
      fetch: (input) => {
        const url = input instanceof Request ? input.url : String(input)
        requests.push(url)
        return Promise.resolve(answer(url))
      },
    }),
  )
  return requests
}

/** `withGitHub`, for a config that `next dev` loads. */
const withGitHubInNextDev = (github: NonNullable<GitPagesOptions['github']>): string[] => {
  vi.stubEnv('NODE_ENV', 'development')
  try {
    return withGitHub(github)
  } finally {
    vi.unstubAllEnvs()
  }
}

test('loadPage reads the live file from disk with GitHub storage on and makes no GitHub request', async () => {
  const requests = withGitHub({ dir: 'site', repo: 'acme/site', token: 'token' })

  expect(await heading()).toEqual({ draftShown: false, heading: 'Live heading' })
  expect(requests).toEqual([])
})

test('under next dev, a config with github publishes to local files without a token', async () => {
  const requests = withGitHubInNextDev({ repo: 'acme/site', token: '' })

  await save('publish', 'Published in dev')

  expect(await fs.readFile(liveFile, 'utf8')).toContain('Published in dev')
  expect(await heading()).toEqual({ draftShown: false, heading: 'Published in dev' })
  expect(requests).toEqual([])
})

test("under next dev, a draft stores the github.author and not the editor's email", async () => {
  withGitHubInNextDev({
    author: () => ({ email: 'bot@example.test', name: 'Site bot' }),
    repo: 'acme/site',
    token: '',
  })

  await save('draft', 'Drafted in dev')

  const draft = await fs.readFile(path.join(rootDir, 'content/pages/_drafts/home.json'), 'utf8')
  expect(JSON.parse(draft)).toMatchObject({
    author: { email: 'bot@example.test', name: 'Site bot' },
  })
  expect(draft).not.toContain(devUser.email)
})

test('loadPage answers null for an unknown slug, defaults without a file, and an error for a broken file', async () => {
  expect(await loadPage({ payload, slug: 'missing' })).toBeNull()

  await fs.rm(liveFile)
  expect(await heading()).toEqual({ draftShown: false, heading: 'Default heading' })

  await writeLive('{ "sections": ')
  await expect(loadPage({ payload, slug: 'home' })).rejects.toThrow(
    `[@dsfiguer/payload-git-pages] ${liveFile} is not JSON. Fix the file or restore it from git.`,
  )
})

test('draftHeaders shows the draft to an admin and the live page to a visitor', async () => {
  await save('draft', 'Draft heading')

  expect(await heading({ draftHeaders: new Headers({ Authorization: `JWT ${token}` }) })).toEqual({
    draftShown: true,
    heading: 'Draft heading',
  })
  expect(await heading({ draftHeaders: new Headers() })).toEqual({
    draftShown: false,
    heading: 'Live heading',
  })
})

const draftWith = (draftHeading: string): string =>
  JSON.stringify({
    author: null,
    base: null,
    blocked: null,
    by: 'Ana',
    content: { sections: { hero: { heading: draftHeading } }, seo: {} },
    note: '',
    publishAt: '2000-01-01T00:00:00.000Z',
    scheduledBy: null,
  })

const writeDraft = async (text: string): Promise<void> => {
  await fs.mkdir(path.dirname(draftFile), { recursive: true })
  await fs.writeFile(draftFile, text)
}

const asAdmin = async (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  authorization = `JWT ${token}`,
): Promise<{ body: unknown; status: number }> => {
  const response = await send(route, {
    headers: { Authorization: authorization, 'Content-Type': 'application/json' },
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { body: await response.json(), status: response.status }
}

const badCredentials = (): Response =>
  Response.json({ message: 'Bad credentials' }, { status: 401 })

const unusableTokens = [
  { code: 'github-token-missing', state: 'no token', status: 503, tokenOption: () => undefined },
  { code: 'github-auth', state: 'a refused token', status: 502, tokenOption: () => 'expired' },
]

test.each(unusableTokens)(
  'with $state, the list, the page, its versions and its draft come from the files on the server',
  async ({ tokenOption }) => {
    await writeDraft(draftWith('Draft heading'))
    withGitHub({ dir: 'site', repo: 'acme/site', token: tokenOption }, badCredentials)

    expect(await asAdmin('GET', '/pages')).toMatchObject({
      body: { pages: [{ label: 'Home', slug: 'home' }] },
      status: 200,
    })
    expect(await asAdmin('GET', '/pages/home')).toMatchObject({
      body: {
        content: { sections: { hero: { heading: 'Draft heading' } } },
        published: { sections: { hero: { heading: 'Live heading' } } },
        uncommitted: false,
      },
      status: 200,
    })
    expect(await asAdmin('GET', '/pages/home/versions')).toMatchObject({
      body: { emptyReason: 'not-connected', versions: [] },
      status: 200,
    })
    expect(await heading({ draftHeaders: new Headers({ Authorization: `JWT ${token}` }) })).toEqual(
      { draftShown: true, heading: 'Draft heading' },
    )
  },
)

test.each(unusableTokens)(
  'with $state, every action that saves is refused and the files on the server stay as they are',
  async ({ code, status, tokenOption }) => {
    const draft = draftWith('Draft heading')
    await writeDraft(draft)
    withGitHub({ repo: 'acme/site', token: tokenOption }, badCredentials)
    const { body } = await asAdmin('GET', '/pages/home')
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the endpoint answers a JSON object
    const { draftSha, sha } = body as Record<string, unknown>
    const input = {
      data: { sections: { hero: { heading: 'Changed' } }, seo: {} },
      expectedDraftSha: draftSha,
      expectedSha: sha,
      publishAt: '2999-01-01T00:00:00.000Z',
    }

    const answers: Record<string, unknown> = {
      'publish-due': await asAdmin('POST', '/publish-due', {}, `Bearer ${scheduleSecret}`),
    }
    const actions = ['draft', 'draft/discard', 'publish', 'schedule', 'unschedule']
    for (const action of actions) {
      answers[action] = await asAdmin('POST', `/pages/home/${action}`, input)
    }
    const refused = { body: { code }, status }
    expect(answers).toMatchObject(
      Object.fromEntries(['publish-due', ...actions].map((action) => [action, refused])),
    )
    expect(await fs.readFile(liveFile, 'utf8')).toBe(pageWith('Live heading'))
    expect(await fs.readFile(draftFile, 'utf8')).toBe(draft)
  },
)

test('once there is a token, the page comes from GitHub again', async () => {
  let current: string | undefined
  withGitHub({ repo: 'acme/site', token: () => current }, (url) =>
    url.includes('/contents/content/pages/home.json')
      ? Response.json({
          type: 'file',
          content: btoa(pageWith('GitHub heading')),
          encoding: 'base64',
          sha: 'github-sha',
        })
      : url.includes('/git/ref/heads/main')
        ? Response.json({ object: { sha: 'head-sha' } })
        : Response.json({ message: 'Not Found' }, { status: 404 }),
  )
  const shown = { content: { sections: { hero: { heading: 'Live heading' } } } }
  expect((await asAdmin('GET', '/pages/home')).body).toMatchObject(shown)

  current = 'ghp_new'

  expect((await asAdmin('GET', '/pages/home')).body).toMatchObject({
    content: { sections: { hero: { heading: 'GitHub heading' } } },
    sha: 'github-sha',
  })
})

test("another GitHub failure is reported, not hidden behind the server's copy", async () => {
  withGitHub({ repo: 'acme/site', token: 'token' }, () =>
    Response.json({ message: 'Server Error' }, { status: 500 }),
  )

  expect(await asAdmin('GET', '/pages/home')).toMatchObject({
    body: { code: 'upstream' },
    status: 502,
  })
})

test("a storage error from the build's other copy of the plugin still shows the server's files", async () => {
  vi.resetModules()
  const otherCopy = await import('../src/errors.js')
  const error = new otherCopy.GitPagesError('github-token-missing')
  const failing = (): Promise<never> => Promise.reject(error)
  withGitHub({ repo: 'acme/site', token: 'token' })
  const runtime = getRuntime(payload.config)
  runtime.storage = {
    commit: failing,
    historyProblem: failing,
    kind: 'github',
    list: failing,
    log: failing,
    read: failing,
    uncommitted: failing,
  }

  expect(await asAdmin('GET', '/pages/home')).toMatchObject({
    body: { content: { sections: { hero: { heading: 'Live heading' } } } },
    status: 200,
  })
  expect(
    await asAdmin('POST', '/pages/home/draft/discard', { expectedDraftSha: null }),
  ).toMatchObject({ body: { code: 'github-token-missing' }, status: 503 })
})
