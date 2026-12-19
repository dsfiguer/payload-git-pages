import sharp from 'sharp'
import { expect, test } from 'vitest'

import { resolveOptions } from '../src/options.js'
import { uploadImage } from '../src/pages/media.js'
import { createLayout } from '../src/shared/layout.js'
import { createGitHubStorage } from '../src/storage/github.js'

type Call = { body: Record<string, unknown>; method: string; path: string }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, { headers, status })

/** GitHub's documented answers for one file at `site/content/home.json`, and the calls it got. */
const fakeGitHub = (overrides: Record<string, () => Response> = {}) => {
  const calls: Call[] = []
  const answers: Record<string, () => Response> = {
    'GET /contents/site/content/home.json': () =>
      json({ type: 'file', content: btoa('{}'), encoding: 'base64', sha: 'live-sha' }),
    'GET /git/commits/head-sha': () => json({ tree: { sha: 'tree-sha' } }),
    'GET /git/ref/heads/release/site': () => json({ object: { sha: 'head-sha' } }),
    'GET /git/trees/release/site:site/content': () =>
      json({
        tree: [
          { type: 'blob', path: 'home.json' },
          { type: 'tree', path: '_drafts' },
        ],
      }),
    'PATCH /git/refs/heads/release/site': () => json({}),
    'POST /git/blobs': () => json({ sha: 'blob-sha' }, 201),
    'POST /git/commits': () => json({ sha: 'commit-sha' }, 201),
    'POST /git/trees': () => json({ sha: 'new-tree-sha' }, 201),
    ...overrides,
  }
  const fetch: typeof globalThis.fetch = (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input)
    const method = init?.method ?? 'GET'
    const route = pathname.replace('/repos/acme/site', '')
    calls.push({
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
      method,
      path: route,
    })
    const answer = answers[`${method} ${route}`]
    return Promise.resolve(answer ? answer() : json({ message: 'Not Found' }, 404))
  }
  const storage = createGitHubStorage({
    branch: 'release/site',
    dir: 'site',
    fetch,
    repo: 'acme/site',
    skipCi: true,
    token: 'token',
  })
  const sent = (method: string, route: string) =>
    calls.filter((call) => call.method === method && call.path === route).map(({ body }) => body)
  return { sent, storage }
}

const change = {
  expect: { 'content/home.json': 'live-sha' },
  files: [{ bytes: new TextEncoder().encode('{}'), path: 'content/home.json' }],
  message: 'Publish Home',
}

test('lists the files of a folder on a branch with a slash in its name', async () => {
  expect(await fakeGitHub().storage.list('content')).toEqual(['home.json'])
})

test('a folder that does not exist is empty, a missing branch is an error', async () => {
  expect(await fakeGitHub().storage.list('content/_drafts')).toEqual([])

  const missing = fakeGitHub({
    'GET /git/ref/heads/release/site': () => json({ message: 'Not Found' }, 404),
  })
  await expect(missing.storage.list('content/_drafts')).rejects.toMatchObject({
    code: 'github-not-found',
  })
})

test('commits into the site folder without forcing the branch', async () => {
  const { sent, storage } = fakeGitHub()

  await storage.commit(change)

  expect(sent('POST', '/git/trees')).toMatchObject([
    { base_tree: 'tree-sha', tree: [{ path: 'site/content/home.json', sha: 'blob-sha' }] },
  ])
  expect(sent('POST', '/git/commits')).toMatchObject([
    { message: 'Publish Home', parents: ['head-sha'] },
  ])
  expect(sent('PATCH', '/git/refs/heads/release/site')).toEqual([
    { force: false, sha: 'commit-sha' },
  ])
})

test('marks only commits that change nothing on the site with [skip ci]', async () => {
  const { sent, storage } = fakeGitHub()

  await storage.commit({ ...change, message: 'Draft: Home', quiet: true })

  expect(sent('POST', '/git/commits')).toMatchObject([{ message: '[skip ci] Draft: Home' }])
})

test('refuses to commit over a file that changed', async () => {
  const { sent, storage } = fakeGitHub()

  await expect(
    storage.commit({ ...change, expect: { 'content/home.json': 'older-sha' } }),
  ).rejects.toMatchObject({ code: 'stale' })
  expect(sent('PATCH', '/git/refs/heads/release/site')).toEqual([])
})

test('tries again when the branch moved during the commit', async () => {
  let attempts = 0
  const { storage } = fakeGitHub({
    'PATCH /git/refs/heads/release/site': () => {
      attempts++
      return attempts === 1 ? json({ message: 'Update is not a fast forward' }, 422) : json({})
    },
  })

  await storage.commit(change)

  expect(attempts).toBe(2)
})

test('reports the rate limit with the time to wait', async () => {
  const { storage } = fakeGitHub({
    'GET /contents/site/content/home.json': () =>
      json({ message: 'API rate limit exceeded' }, 403, { 'retry-after': '30' }),
  })

  await expect(storage.read('content/home.json')).rejects.toMatchObject({
    code: 'rate-limited',
    retryAfterSeconds: 30,
  })
})

test('an image that is already stored is not downloaded to find that out', async () => {
  const bytes = new Uint8Array(
    await sharp({ create: { background: '#336699', channels: 3, height: 10, width: 20 } })
      .png()
      .toBuffer(),
  )
  const options = resolveOptions({
    pages: [{ slug: 'home', label: 'Home', sections: [] }],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  const layout = createLayout({ contentDir: '', globalsDir: '', mediaDir: options.media.dir })
  const stored: string[] = []
  const { sent, storage } = fakeGitHub({
    'GET /git/trees/release/site:site/public/content-media': () =>
      json({ tree: stored.map((path) => ({ type: 'blob', path })) }),
  })
  const upload = () =>
    uploadImage({ layout, options, sharp, storage }, { author: undefined, name: '' }, bytes)

  const { src } = await upload()
  expect(sent('POST', '/git/commits')).toHaveLength(1)
  const filename = src.replace('/content-media/', '')
  const download = `/contents/site/public/content-media/${filename}`
  const downloadsBefore = sent('GET', download).length
  stored.push(filename)

  expect((await upload()).src).toBe(src)
  expect(sent('GET', download)).toHaveLength(downloadsBefore)
  expect(sent('POST', '/git/commits')).toHaveLength(1)
})

test('keeps at most 16 MB of answers, dropping the oldest first', async () => {
  const content = 'A'.repeat(200 * 1024)
  const notModified: string[] = []
  const storage = createGitHubStorage({
    branch: 'main',
    dir: '',
    fetch: (input, init) => {
      const { pathname } = new URL(input instanceof Request ? input.url : input)
      const etag = `"${pathname}"`
      if (new Headers(init?.headers).get('if-none-match') === etag) {
        notModified.push(pathname)
        return Promise.resolve(new Response(null, { status: 304 }))
      }
      return Promise.resolve(
        json({ type: 'file', content, encoding: 'base64', sha: pathname }, 200, { etag }),
      )
    },
    repo: 'acme/site',
    skipCi: true,
    token: 'token',
  })
  for (let index = 0; index < 100; index++) {
    await storage.read(`${index}.json`)
  }

  await storage.read('99.json')
  await storage.read('0.json')

  expect(notModified).toEqual(['/repos/acme/site/contents/99.json'])
})
