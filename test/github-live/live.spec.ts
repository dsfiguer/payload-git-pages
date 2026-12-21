import { randomBytes, randomUUID } from 'node:crypto'

import { afterAll, describe, expect, test, vi } from 'vitest'

import { GitPagesError } from '../../src/errors.js'
import { isObject } from '../../src/shared/objects.js'
import { createGitHubStorage } from '../../src/storage/github.js'
import type { StoragePort } from '../../src/storage/port.js'

const repo = process.env.GIT_PAGES_LIVE_REPO ?? ''
const token = process.env.GIT_PAGES_LIVE_TOKEN ?? ''
const apiUrl = process.env.GIT_PAGES_LIVE_API_URL ?? 'https://api.github.com'
const configured = /^[\w.-]+\/[\w.-]+$/.test(repo) && token !== ''

const runId = `${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`
const createdBranches: string[] = []
const createdRulesets: number[] = []

const api = async (method: string, route: string, body?: unknown): Promise<Response> =>
  fetch(`${apiUrl}/repos/${repo}${route}`, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    method,
  })

const apiJson = async (method: string, route: string, body?: unknown): Promise<unknown> => {
  const response = await api(method, route, body)
  if (!response.ok) {
    throw new Error(`${method} ${route} answered ${response.status}: ${await response.text()}`)
  }
  return response.status === 204 ? null : response.json()
}

const field = (value: unknown, ...keys: string[]): unknown =>
  keys.reduce<unknown>((current, key) => (isObject(current) ? current[key] : undefined), value)

/** A new branch, named for this run only, cut from the default branch. */
const createBranch = async (suffix: string): Promise<string> => {
  const name = `git-pages-live/${runId}/${suffix}`
  const defaultBranch = String(field(await apiJson('GET', ''), 'default_branch'))
  const sha = String(
    field(await apiJson('GET', `/git/ref/heads/${defaultBranch}`), 'object', 'sha'),
  )
  await apiJson('POST', '/git/refs', { ref: `refs/heads/${name}`, sha })
  createdBranches.push(name)
  return name
}

const storageOn = (branch: string, getToken: (() => string) | string = token): StoragePort =>
  createGitHubStorage({
    apiUrl,
    branch,
    dir: `live-${runId}`,
    repo,
    skipCi: true,
    token: getToken,
  })

const failureOf = async (action: Promise<unknown>): Promise<GitPagesError> => {
  const failure: unknown = await action.then(
    () => null,
    (error: unknown) => error,
  )
  if (!(failure instanceof GitPagesError)) {
    throw new TypeError(`expected a GitPagesError, got ${String(failure)}`)
  }
  return failure
}

const encode = (text: string): Uint8Array => new TextEncoder().encode(text)

afterAll(async () => {
  if (!configured) {
    return
  }
  for (const id of createdRulesets) {
    await api('DELETE', `/rulesets/${id}`)
  }
  for (const branch of createdBranches) {
    await api('DELETE', `/git/refs/heads/${branch.split('/').map(encodeURIComponent).join('/')}`)
  }
})

describe.skipIf(!configured)('GitHub storage against a real repo', () => {
  test('a branch with a slash in its name takes a commit and reads it back', async () => {
    const branch = await createBranch('team/site')
    const storage = storageOn(branch)

    const sha = await storage.commit({
      expect: { 'content/home.json': null },
      files: [{ bytes: encode('{"live":true}'), path: 'content/home.json' }],
      message: 'Live test: slash branch',
      quiet: true,
    })

    expect(sha).toMatch(/^[0-9a-f]{40}$/)
    expect(new TextDecoder().decode((await storage.read('content/home.json'))?.bytes)).toBe(
      '{"live":true}',
    )
    expect(await storage.list('content')).toEqual(['home.json'])
    expect((await storage.log('content/home.json', 5))[0]?.message).toContain('[skip ci]')
  })

  test('a file over 1 MB reads back byte for byte', async () => {
    const branch = await createBranch('large')
    const storage = storageOn(branch)
    const bytes = new Uint8Array(randomBytes(1_500_000))

    await storage.commit({
      expect: { 'large.bin': null },
      files: [{ bytes, path: 'large.bin' }],
      message: 'Live test: file over 1 MB',
      quiet: true,
    })

    const stored = await storage.read('large.bin')
    expect(stored?.bytes.length).toBe(bytes.length)
    expect(Buffer.from(stored?.bytes ?? []).equals(Buffer.from(bytes))).toBe(true)
  })

  test('a token function is called once per request to the plugin', async () => {
    const branch = await createBranch('token-function')
    const getToken = vi.fn<() => string>(() => token)
    const storage = storageOn(branch, getToken)

    const view = storage.forRequest?.()
    await view?.list('')
    await view?.read('missing.json')

    expect(getToken).toHaveBeenCalledTimes(1)
  })

  test('a bad token gives github-auth', async () => {
    const branch = await createBranch('bad-token')

    const failure = await failureOf(storageOn(branch, 'ghp_not-a-real-token').list(''))

    expect(failure.code).toBe('github-auth')
  })

  test('a file that .gitattributes sends to LFS is refused and nothing is committed', async () => {
    const branch = await createBranch('lfs')
    const storage = storageOn(branch)
    await storage.commit({
      expect: { '.gitattributes': null },
      files: [
        { bytes: encode('*.lfsbin filter=lfs diff=lfs merge=lfs -text\n'), path: '.gitattributes' },
      ],
      message: 'Live test: LFS rule',
      quiet: true,
    })
    const before = await storage.log('', 1)

    const failure = await failureOf(
      storage.commit({
        checkLfs: true,
        expect: { 'image.lfsbin': null },
        files: [{ bytes: encode('not a pointer'), path: 'image.lfsbin' }],
        message: 'Live test: LFS file',
        quiet: true,
      }),
    )

    expect(failure.code).toBe('lfs-tracked')
    expect(await storage.read('image.lfsbin')).toBeNull()
    expect((await storage.log('', 1))[0]?.sha).toBe(before[0]?.sha)
  })

  test('branch protection that needs a pull request gives branch-protected', async () => {
    const branch = await createBranch('protected')
    const route = `/branches/${branch.split('/').map(encodeURIComponent).join('/')}/protection`
    await apiJson('PUT', route, {
      enforce_admins: true,
      required_pull_request_reviews: { required_approving_review_count: 1 },
      required_status_checks: null,
      restrictions: null,
    })

    const failure = await failureOf(
      storageOn(branch).commit({
        expect: { 'content/home.json': null },
        files: [{ bytes: encode('{}'), path: 'content/home.json' }],
        message: 'Live test: protected branch',
      }),
    )

    expect(failure.code).toBe('branch-protected')
    expect(failure.params).toMatchObject({ branch })
  })

  test('a ruleset that needs a pull request gives branch-protected', async () => {
    const branch = await createBranch('ruleset')
    const ruleset = await apiJson('POST', '/rulesets', {
      bypass_actors: [],
      conditions: { ref_name: { exclude: [], include: [`refs/heads/${branch}`] } },
      enforcement: 'active',
      name: `git-pages-live-${runId}`,
      rules: [
        {
          type: 'pull_request',
          parameters: {
            dismiss_stale_reviews_on_push: false,
            require_code_owner_review: false,
            require_last_push_approval: false,
            required_approving_review_count: 1,
            required_review_thread_resolution: false,
          },
        },
      ],
      target: 'branch',
    })
    createdRulesets.push(Number(field(ruleset, 'id')))

    const failure = await failureOf(
      storageOn(branch).commit({
        expect: { 'content/home.json': null },
        files: [{ bytes: encode('{}'), path: 'content/home.json' }],
        message: 'Live test: ruleset',
      }),
    )

    expect(failure.code).toBe('branch-protected')
  })
})

test.skipIf(configured)('is skipped without GIT_PAGES_LIVE_REPO and GIT_PAGES_LIVE_TOKEN', () => {
  expect(configured).toBe(false)
})
