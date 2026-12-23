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
const withGitHub = (github: NonNullable<GitPagesOptions['github']>): string[] => {
  const requests: string[] = []
  const runtime = getRuntime(payload.config)
  const local = { ...runtime }
  onTestFinished(() => {
    Object.assign(runtime, local)
  })
  Object.assign(
    runtime,
    createRuntime(resolveOptions({ ...options, github }), {
      fetch: (input) => {
        requests.push(input instanceof Request ? input.url : String(input))
        return Promise.resolve(Response.json({ message: 'Not Found' }, { status: 404 }))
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
