import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import nodePath from 'node:path'

import sharp from 'sharp'
import { expect, onTestFinished, test, vi } from 'vitest'

import { GitPagesError } from '../src/errors.js'
import { resolveOptions } from '../src/options.js'
import { actorOf } from '../src/pages/deps.js'
import { readMedia, uploadImage } from '../src/pages/media.js'
import { listVersions } from '../src/pages/queries.js'
import { publishDue } from '../src/pages/scheduler.js'
import { createLayout } from '../src/shared/layout.js'
import { createGitHubStorage, type GitHubStorageOptions } from '../src/storage/github.js'
import { createLocalStorage } from '../src/storage/local.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

type Call = { body: Record<string, unknown>; method: string; path: string }

const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  Response.json(body, { headers, status })

/** GitHub's documented answers for one file at `site/content/home.json`, and the calls it got. */
const fakeGitHub = (
  overrides: Record<string, () => Response> = {},
  wait: (milliseconds: number) => Promise<void> = () => Promise.resolve(),
) => {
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
    apiUrl: 'https://api.github.com',
    branch: 'release/site',
    dir: 'site',
    fetch,
    repo: 'acme/site',
    skipCi: true,
    token: 'token',
    wait,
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

test.each([
  [0, [125, 250]],
  [0.5, [187.5, 375]],
])('waits longer before each new try, by a random amount (random %d)', async (random, delays) => {
  const spy = vi.spyOn(Math, 'random').mockReturnValue(random)
  onTestFinished(() => spy.mockRestore())
  const waits: number[] = []
  const { sent, storage } = fakeGitHub(
    {
      'PATCH /git/refs/heads/release/site': () =>
        json({ message: 'Update is not a fast forward' }, 422),
    },
    (milliseconds) => {
      waits.push(milliseconds)
      return Promise.resolve()
    },
  )

  await expect(storage.commit(change)).rejects.toMatchObject({ code: 'branch-busy' })
  expect(sent('PATCH', '/git/refs/heads/release/site')).toHaveLength(3)
  // Between the three tries only: nothing to wait for after the last.
  expect(waits).toEqual(delays)
})

test.each([
  [422, 'Protected branch update failed for refs/heads/release/site.'],
  [409, 'Repository rule violations found\n\nChanges must be made through a pull request.'],
])(
  'a ref update that GitHub refuses with %i for a branch rule is not retried',
  async (status, message) => {
    let attempts = 0
    const { storage } = fakeGitHub({
      'PATCH /git/refs/heads/release/site': () => {
        attempts++
        return json({ message }, status)
      },
    })

    await expect(storage.commit(change)).rejects.toMatchObject({
      code: 'branch-protected',
      params: { branch: 'release/site' },
    })
    expect(attempts).toBe(1)
  },
)

test.each([
  [422, 'Changes must be made through a pull request.', 'branch-protected'],
  [
    409,
    'At least 1 approving review is required by reviewers with write access.',
    'branch-protected',
  ],
  [422, 'Reference update failed', 'upstream'],
])(
  'a ref update refused with %i "%s" gives %s and is not retried',
  async (status, message, code) => {
    let attempts = 0
    const { storage } = fakeGitHub({
      'PATCH /git/refs/heads/release/site': () => {
        attempts++
        return json({ message }, status)
      },
    })

    await expect(storage.commit(change)).rejects.toMatchObject({ code })
    expect(attempts).toBe(1)
  },
)

/**
 * A GitHub whose ref update moves the branch to `head` (null: leaves it) and whose answer to it
 * is then `answer`: a lost connection, a timeout or a 5xx.
 */
const unansweredUpdate = (
  head: null | string,
  answer: () => Response,
  overrides: Record<string, () => Response> = {},
) => {
  let branchHead = 'head-sha'
  return fakeGitHub({
    'GET /git/ref/heads/release/site': () => json({ object: { sha: branchHead } }),
    'PATCH /git/refs/heads/release/site': () => {
      branchHead = head ?? branchHead
      return answer()
    },
    ...overrides,
  })
}

const dropped = (): Response => {
  throw new TypeError('fetch failed')
}
const timedOut = (): Response => {
  throw new DOMException('The operation was aborted due to timeout', 'TimeoutError')
}
const serverError = (): Response => json({ message: 'Server Error' }, 502)
const compared = (status: string) => () => json({ status })

test.each([
  ['the connection drops', dropped],
  ['the request times out', timedOut],
  ['GitHub answers 502', serverError],
])('a ref update that was applied is a success when %s', async (_, answer) => {
  const { sent, storage } = unansweredUpdate('commit-sha', answer)

  await expect(storage.commit(change)).resolves.toBe('commit-sha')
  expect(sent('POST', '/git/commits')).toHaveLength(1)
  expect(sent('PATCH', '/git/refs/heads/release/site')).toHaveLength(1)
})

test.each([
  ['the connection drops', dropped],
  ['GitHub answers 502', serverError],
])('an applied ref update with a later commit on top is a success when %s', async (_, answer) => {
  const { sent, storage } = unansweredUpdate('later-sha', answer, {
    'GET /compare/commit-sha...later-sha': compared('ahead'),
  })

  await expect(storage.commit(change)).resolves.toBe('commit-sha')
  expect(sent('POST', '/git/commits')).toHaveLength(1)
  expect(sent('PATCH', '/git/refs/heads/release/site')).toHaveLength(1)
})

test.each([
  ['the branch did not move', null, {}],
  [
    'the branch moved to a commit without it',
    'other-sha',
    { 'GET /compare/commit-sha...other-sha': compared('diverged') },
  ],
  [
    'the comparison with the new head fails',
    'other-sha',
    { 'GET /compare/commit-sha...other-sha': dropped },
  ],
])('a lost ref update stays an error when %s', async (_, head, overrides) => {
  const { sent, storage } = unansweredUpdate(head, dropped, overrides)

  await expect(storage.commit(change)).rejects.toMatchObject({
    cause: { message: 'fetch failed' },
    code: 'upstream',
  })
  expect(sent('POST', '/git/commits')).toHaveLength(1)
  expect(sent('PATCH', '/git/refs/heads/release/site')).toHaveLength(1)
})

test.each([
  ['the connection drops', dropped, 'fetch failed'],
  ['GitHub answers 502', serverError, 'GitHub answered 502: Server Error'],
])(
  'when %s and the branch cannot be read back, the error is that of the ref update',
  async (_, answer, cause) => {
    let reads = 0
    const { storage } = fakeGitHub({
      'GET /git/ref/heads/release/site': () =>
        ++reads === 1
          ? json({ object: { sha: 'head-sha' } })
          : json({ message: 'API rate limit exceeded' }, 403, { 'retry-after': '30' }),
      'PATCH /git/refs/heads/release/site': answer,
    })

    await expect(storage.commit(change)).rejects.toMatchObject({
      cause: { message: cause },
      code: 'upstream',
    })
    expect(reads).toBe(2)
  },
)

test('github.author decides the commit author', async () => {
  const user = {
    collection: 'users' as const,
    createdAt: '',
    email: 'ana@example.test',
    id: 1,
    updatedAt: '',
  }
  const commitAuthorFor = async (
    author: (() => null) | (() => { email: string; name: string }) | undefined,
  ) => {
    const { github } = resolveOptions({
      github: { author, repo: 'acme/site', token: 'token' },
      pages: [{ slug: 'home', label: 'Home', sections: [] }],
      sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
    })
    const { sent, storage } = fakeGitHub()
    await storage.commit({ ...change, author: actorOf(user, github?.author ?? null).author })
    return sent('POST', '/git/commits')[0]?.author
  }

  expect(await commitAuthorFor(undefined)).toEqual({ email: 'ana@example.test', name: 'ana' })
  expect(await commitAuthorFor(() => null)).toBeUndefined()
  expect(await commitAuthorFor(() => ({ email: 'bot@example.test', name: 'Site bot' }))).toEqual({
    email: 'bot@example.test',
    name: 'Site bot',
  })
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
    apiUrl: 'https://api.github.com',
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

/** A storage whose requests are recorded: the bearer and the URL of each. */
const recordingStorage = (
  token: GitHubStorageOptions['token'],
  apiUrl = 'https://api.github.com',
  answers: Record<string, () => Response> = {},
) => {
  const requests: { bearer: null | string; url: string }[] = []
  const storage = createGitHubStorage({
    apiUrl,
    branch: 'main',
    dir: '',
    fetch: (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      requests.push({ bearer: new Headers(init?.headers).get('authorization'), url })
      const { pathname } = new URL(url)
      const route = pathname.replace(/^.*\/repos\/acme\/site/, '')
      const answer = answers[`${init?.method ?? 'GET'} ${route}`]
      return Promise.resolve(
        answer
          ? answer()
          : route === '/git/ref/heads/main'
            ? json({ object: { sha: 'head-sha' } })
            : json({ type: 'file', content: btoa('{}'), encoding: 'base64', sha: 'file-sha' }),
      )
    },
    repo: 'acme/site',
    skipCi: true,
    token,
  })
  return { requests, storage }
}

test('a token function runs once per request to the plugin and its token is the bearer', async () => {
  const getToken = vi.fn<() => string>(() => 'ghs_installation-token')
  const { requests, storage } = recordingStorage(getToken)

  const view = storage.forRequest?.()
  await view?.read('a.json')
  await view?.read('b.json')
  await view?.list('content')

  expect(getToken).toHaveBeenCalledTimes(1)
  expect(requests.length).toBeGreaterThan(2)
  expect(new Set(requests.map(({ bearer }) => bearer))).toEqual(
    new Set(['Bearer ghs_installation-token']),
  )

  await storage.forRequest?.().read('a.json')
  expect(getToken).toHaveBeenCalledTimes(2)
})

test('a token function gives the token it returns at each request, never an older one', async () => {
  let current = 'ghs_first'
  const { requests, storage } = recordingStorage(() => current)

  await storage.forRequest?.().read('a.json')
  current = 'ghs_second'
  await storage.forRequest?.().read('a.json')

  expect(requests.map(({ bearer }) => bearer)).toEqual(
    expect.arrayContaining(['Bearer ghs_first', 'Bearer ghs_second']),
  )
  expect(requests.at(-1)?.bearer).toBe('Bearer ghs_second')
})

test.each([undefined, '', '   '])(
  'a token function that returns %j fails with github-token-missing and asks GitHub nothing',
  async (empty) => {
    const { requests, storage } = recordingStorage(() => empty)

    await expect(storage.forRequest?.().read('a.json')).rejects.toMatchObject({
      code: 'github-token-missing',
    })
    expect(requests).toEqual([])
  },
)

const secretToken = 'ghs_secret-value-123'

test.each([
  ['throws', () => Promise.reject(new Error('vault is down')), 'vault is down'],
  ['returns a line break', () => `${secretToken}\nX-Evil: 1`, 'a token never has'],
  ['returns a carriage return', () => `${secretToken}\r`, 'a token never has'],
  ['returns a NUL', () => `${secretToken}\0`, 'a token never has'],
])(
  'a token function that %s fails with github-auth and never logs the token',
  async (_, getToken, cause) => {
    const { requests, storage } = recordingStorage(getToken)

    const failure: unknown = await storage
      .forRequest?.()
      .read('a.json')
      .catch((error: unknown) => error)

    if (!(failure instanceof GitPagesError)) {
      throw new TypeError('expected a GitPagesError')
    }
    expect(failure).toMatchObject({ code: 'github-auth', params: { repo: 'acme/site' } })
    expect(String(failure.cause)).toContain(cause)
    expect(JSON.stringify([String(failure.cause), failure.message])).not.toContain(secretToken)
    expect(requests).toEqual([])
  },
)

test('github.apiUrl sends every request to that base, with its trailing slash trimmed', async () => {
  const { github } = resolveOptions({
    github: { apiUrl: 'https://ghe.example.com/api/v3//', repo: 'acme/site', token: 'token' },
    pages: [{ slug: 'home', label: 'Home', sections: [] }],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  expect(github?.apiUrl).toBe('https://ghe.example.com/api/v3')
  const { requests, storage } = recordingStorage('token', github?.apiUrl)

  await storage.read('content/home.json')
  await storage.commit({ ...change, expect: { 'content/home.json': 'file-sha' } }).catch(() => {})

  expect(requests.length).toBeGreaterThan(1)
  for (const { url } of requests) {
    expect(url.startsWith('https://ghe.example.com/api/v3/repos/acme/site/')).toBe(true)
  }
})

const lfsRules = '*.webp filter=lfs diff=lfs merge=lfs -text\n'

const uploadOnGitHub = async (attributes: null | string) => {
  const options = resolveOptions({
    pages: [{ slug: 'home', label: 'Home', sections: [] }],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  const layout = createLayout({ contentDir: '', globalsDir: '', mediaDir: options.media.dir })
  const bytes = new Uint8Array(
    await sharp({ create: { background: '#336699', channels: 3, height: 10, width: 20 } })
      .webp()
      .toBuffer(),
  )
  const github = fakeGitHub({
    'GET /contents/site/.gitattributes': () =>
      attributes === null
        ? json({ message: 'Not Found' }, 404)
        : json({ type: 'file', content: btoa(attributes), encoding: 'base64', sha: 'attr-sha' }),
    'GET /git/trees/release/site:site/public/content-media': () => json({ tree: [] }),
  })
  const uploaded = await uploadImage(
    { layout, options, sharp, storage: github.storage },
    { author: undefined, name: '' },
    bytes,
  ).then(
    (image) => ({ error: undefined, image }),
    (error: unknown) => ({ error, image: undefined }),
  )
  return { ...github, ...uploaded }
}

test('an image upload that .gitattributes sends to LFS is refused and nothing is committed', async () => {
  const { error, sent } = await uploadOnGitHub(lfsRules)

  expect(error).toBeInstanceOf(GitPagesError)
  expect(error).toMatchObject({ code: 'lfs-tracked' })
  expect(sent('POST', '/git/blobs')).toEqual([])
  expect(sent('POST', '/git/commits')).toEqual([])
  expect(sent('PATCH', '/git/refs/heads/release/site')).toEqual([])
})

test.each([
  ['no .gitattributes', null],
  ['a .gitattributes with another rule', '*.psd filter=lfs diff=lfs merge=lfs -text\n'],
  ['a rule that unsets the filter', `${lfsRules}*.webp -filter\n`],
])('an image upload still commits with %s', async (_, attributes) => {
  const { error, image, sent } = await uploadOnGitHub(attributes)

  expect(error).toBeUndefined()
  expect(image?.src).toMatch(/^\/content-media\/[0-9a-f]{16}\.webp$/)
  expect(sent('POST', '/git/commits')).toHaveLength(1)
})

test('local storage commits an image without reading .gitattributes', async () => {
  const rootDir = await fs.mkdtemp(nodePath.join(temporaryDirectory, 'lfs-local-'))
  await fs.writeFile(nodePath.join(rootDir, '.gitattributes'), lfsRules)
  const options = resolveOptions({
    pages: [{ slug: 'home', label: 'Home', sections: [] }],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  const layout = createLayout({ contentDir: '', globalsDir: '', mediaDir: options.media.dir })
  const bytes = new Uint8Array(
    await sharp({ create: { background: '#336699', channels: 3, height: 10, width: 20 } })
      .webp()
      .toBuffer(),
  )

  const { src } = await uploadImage(
    { layout, options, sharp, storage: createLocalStorage({ rootDir }) },
    { author: undefined, name: '' },
    bytes,
  )

  expect(await fs.readdir(nodePath.join(rootDir, options.media.dir))).toEqual([
    src.replace('/content-media/', ''),
  ])
})

test('with GitHub, a page never published says that publishing creates the first version', async () => {
  const options = resolveOptions({
    pages: [{ slug: 'home', label: 'Home', sections: [] }],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  const layout = createLayout({
    contentDir: 'content',
    globalsDir: '',
    mediaDir: options.media.dir,
  })
  const { storage } = fakeGitHub({
    'GET /commits': () => json([]),
    'GET /contents/site/content/home.json': () => json({ message: 'Not Found' }, 404),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- listing versions reads nothing else
  const deps = { layout, localization: false, options, storage } as unknown as Parameters<
    typeof listVersions
  >[0]

  expect(await listVersions(deps, { ...options.pages[0]!, kind: 'page' })).toEqual({
    current: null,
    emptyReason: 'not-published',
    file: 'content/home.json',
    uncommitted: false,
    versions: [],
  })
})

/** A repo whose media folder holds `files` by name, and the requests made for them. */
const mediaRepo = (files: Record<string, Uint8Array>) => {
  const requests: string[] = []
  const storage = createGitHubStorage({
    apiUrl: 'https://api.github.com',
    branch: 'main',
    dir: '',
    fetch: (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : input)
      const name = pathname.split('/').at(-1) ?? ''
      requests.push(name)
      const bytes = files[name]
      if (!bytes) {
        return Promise.resolve(json({ message: 'Not Found' }, 404))
      }
      const content = Buffer.from(bytes).toString('base64')
      // Over 1 MB the contents API names the blob only.
      const large = bytes.length > 1024 * 1024 && pathname.includes('/contents/')
      return Promise.resolve(
        json({
          type: 'file',
          content: large ? '' : content,
          encoding: large ? 'none' : 'base64',
          sha: name,
        }),
      )
    },
    repo: 'acme/site',
    skipCi: true,
    token: 'token',
  })
  const layout = createLayout({ contentDir: '', globalsDir: '', mediaDir: 'media' })
  /** Reads an image as the media route does, with the storage of a new request. */
  const read = async (name: string) => {
    const view = storage.forRequest?.() ?? storage
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- reading media uses nothing else
    const deps = { layout, storage: view } as unknown as Parameters<typeof readMedia>[0]
    return (await readMedia(deps, name))?.bytes
  }
  return { read, requests }
}

const hashNameOf = (bytes: Uint8Array): string =>
  `${createHash('sha256').update(bytes).digest('hex').slice(0, 16)}.png`

const imageOf = (length: number, fill: number): { bytes: Uint8Array; name: string } => {
  const bytes = new Uint8Array(length).fill(fill)
  return { bytes, name: hashNameOf(bytes) }
}

test.each([
  ['300 KB', 300 * 1024, 1],
  ['2 MB', 2 * 1024 * 1024, 2],
])(
  'an image of %s named by its content is fetched from GitHub once',
  async (_, length, requestCount) => {
    const image = imageOf(length, 1)
    const { read, requests } = mediaRepo({ [image.name]: image.bytes })

    // `equals`, as `toEqual` walks megabytes byte by byte.
    expect(Buffer.from((await read(image.name))!).equals(image.bytes)).toBe(true)
    expect(Buffer.from((await read(image.name))!).equals(image.bytes)).toBe(true)

    expect(requests).toHaveLength(requestCount)
  },
)

test.each(['logo.png', '0123456789abcdef.png'])(
  'an image not named by its content (%s) is fetched each time',
  async (name) => {
    const files = { [name]: new Uint8Array(300 * 1024) }
    const { read, requests } = mediaRepo(files)

    await read(name)
    files[name] = new Uint8Array([2])

    expect(await read(name)).toEqual(new Uint8Array([2]))
    expect(requests).toHaveLength(2)
  },
)

test('keeps at most 32 MB of images, dropping the least recently shown first', async () => {
  const images = [0, 1, 2, 3, 4].map((fill) => imageOf(8 * 1024 * 1024, fill))
  const [first, second, third, fourth, fifth] = images.map(({ name }) => name)
  const { read, requests } = mediaRepo(
    Object.fromEntries(images.map(({ bytes, name }) => [name, bytes])),
  )
  for (const name of [first, second, third, fourth, first, fifth]) {
    // oxlint-disable-next-line no-await-in-loop -- in order: the order decides what is dropped
    await read(name!)
  }
  const fetched = requests.length

  await read(first!)
  await read(fifth!)
  expect(requests).toHaveLength(fetched)

  await read(second!)
  expect(requests.length).toBeGreaterThan(fetched)
})

test('publish-due on GitHub publishes all due pages in one commit', async () => {
  const options = resolveOptions({
    pages: [
      { slug: 'about', label: 'About', sections: [] },
      { slug: 'home', label: 'Home', sections: [] },
    ],
    sections: [{ slug: 'hero', fields: [], label: 'Hero' }],
  })
  const layout = createLayout({
    contentDir: 'content',
    globalsDir: 'globals',
    mediaDir: options.media.dir,
  })
  const draft = JSON.stringify({ content: { sections: {} }, publishAt: '2000-01-01T00:00:00Z' })
  const stored = () =>
    json({ type: 'file', content: btoa(draft), encoding: 'base64', sha: 'draft-sha' })
  const { sent, storage } = fakeGitHub({
    'GET /contents/site/content/_drafts/about.json': stored,
    // Neither page has a live file, as the drafts' missing `base` says.
    'GET /contents/site/content/home.json': () => json({ message: 'Not Found' }, 404),
    'GET /contents/site/content/_drafts/home.json': stored,
    'GET /git/trees/release/site:site/content/_drafts': () =>
      json({ tree: ['about.json', 'home.json'].map((path) => ({ type: 'blob', path })) }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- publish-due uses nothing else here
  const deps = {
    afterPublish: () => Promise.resolve(),
    engine: { validate: () => Promise.resolve(null) },
    layout,
    localization: false,
    options,
    storage,
  } as unknown as Parameters<typeof publishDue>[0]

  expect(await publishDue(deps, new Date())).toMatchObject({ published: ['about', 'home'] })
  expect(sent('POST', '/git/commits')).toHaveLength(1)
})
