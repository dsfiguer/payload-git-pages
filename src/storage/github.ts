import { createHash } from 'node:crypto'
import path from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

import { GitPagesError } from '../errors.js'
import type { GitHubTokenOption } from '../options.js'
import { TOKEN_PATTERN } from '../shared/constants.js'
import { asObject } from '../shared/objects.js'
import { contentNameOf } from './contentName.js'
import { type AttributesFile, isLfsTracked } from './gitattributes.js'
import type { CommitInfo, CommitInput, StoragePort, StoredFile } from './port.js'
import { createSizedCache } from './sizedCache.js'

export type GitHubStorageOptions = {
  /** REST API base, without a trailing slash. */
  apiUrl: string
  branch: string
  /** Site folder inside the repo; '' for the repo root. */
  dir: string
  /** Replaces the global `fetch`, for tests. */
  fetch?: typeof fetch
  repo: string
  skipCi: boolean
  token: GitHubTokenOption
  /** Replaces the timer between tries of a commit, for tests. */
  wait?: (milliseconds: number) => Promise<void>
}

const ATTRIBUTES_FILE = '.gitattributes'

const RETRIES_ON_RACE = 3
const RETRY_BASE_MS = 250
const REQUEST_TIMEOUT_MS = 30_000
const BRANCH_CONFIRM_TTL_MS = 60_000
const CACHE_MAX_ENTRIES = 500
const CACHE_MAX_LENGTH = 16 * 1024 * 1024
const CACHE_MAX_BODY_LENGTH = 256 * 1024
const IMAGE_CACHE_MAX_BYTES = 32 * 1024 * 1024

/** Doubles with each try; half of it random, so saves that collided spread out. */
const retryDelayMs = (attempt: number): number =>
  RETRY_BASE_MS * 2 ** (attempt - 1) * (0.5 + Math.random() / 2)

/** Named by its own bytes, as uploaded images are, so the name never means other bytes. */
const isNamedByContent = (relative: string, bytes: Uint8Array): boolean =>
  path.posix.basename(relative).startsWith(`${contentNameOf(bytes)}.`)

const fromBase64 = (base64: string): Uint8Array =>
  new Uint8Array(Buffer.from(base64.replace(/\s/g, ''), 'base64'))

const encodePath = (relative: string): string =>
  relative.split('/').map(encodeURIComponent).join('/')

type CachedBody = { body: string; etag: string }

const messageOf = async (response: Response): Promise<string> => {
  try {
    return text(asObject(await response.json()).message) || response.statusText
  } catch {
    return response.statusText
  }
}

/** A body read; one that fails midway (the request timed out, the connection dropped) is `upstream`. */
const bodyOf = async <Body>(read: () => Promise<Body>): Promise<Body> => {
  try {
    return await read()
  } catch (error) {
    throw new GitPagesError('upstream', {}, { cause: error })
  }
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

/** A string GitHub's answer must contain; anything else means it did not answer as documented. */
const requireText = (value: unknown, what: string): string => {
  if (typeof value !== 'string' || value === '') {
    throw new GitPagesError('upstream', {}, { cause: new Error(`GitHub's answer has no ${what}`) })
  }
  return value
}

// GitHub's wording when branch protection or a ruleset refuses a ref update.
const RULE_REFUSAL =
  /protected (branch|ref)|rule violation|signature|status check|approving review|pull request|merge queue|not authorized to push|locked/i

/**
 * True when a refused ref update lost a race, the one refusal worth retrying. Any other 409 or 422
 * throws: `branch-protected` when GitHub names a branch rule, else `upstream`.
 */
const isRace = async (response: Response, branch: string): Promise<boolean> => {
  if (response.status !== 409 && response.status !== 422) {
    return false
  }
  const message = await messageOf(response)
  if (/fast.forward/i.test(message)) {
    return true
  }
  const cause = new Error(`GitHub answered ${response.status}: ${message}`)
  throw RULE_REFUSAL.test(message)
    ? new GitPagesError('branch-protected', { branch }, { cause })
    : new GitPagesError('upstream', {}, { cause })
}

const rowsOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

/**
 * Commits to one GitHub repo through the Git Data API. Reads cache their bodies by ETag: a
 * repeated GET sends If-None-Match, and GitHub's 304 does not count against the rate limit.
 * The cache is keyed by a hash of the token, so one token's cached reads never serve another's;
 * the oldest entries go first past CACHE_MAX_ENTRIES, or once the bodies pass CACHE_MAX_LENGTH
 * together, and a body over CACHE_MAX_BODY_LENGTH (an image) is not kept.
 * A file named by its content is kept as bytes instead, up to IMAGE_CACHE_MAX_BYTES in all, and
 * read without asking GitHub, whatever the token: it cannot have changed.
 */
export const createGitHubStorage = (options: GitHubStorageOptions): StoragePort => {
  const { branch, dir, repo, skipCi, token } = options
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  const wait = options.wait ?? ((milliseconds: number) => sleep(milliseconds))
  const api = `${options.apiUrl}/repos/${repo}`
  const inRepo = (relative: string): string => [dir, relative].filter(Boolean).join('/')
  const cache = createSizedCache<CachedBody>(
    ({ body }) => body.length,
    CACHE_MAX_LENGTH,
    CACHE_MAX_ENTRIES,
  )
  const images = createSizedCache<StoredFile>(({ bytes }) => bytes.length, IMAGE_CACHE_MAX_BYTES)
  let branchConfirmedAt = Number.NEGATIVE_INFINITY

  const resolveToken = async (): Promise<string> => {
    let resolved: unknown
    try {
      resolved = typeof token === 'function' ? await token() : token
    } catch (error) {
      throw new GitPagesError('github-auth', { repo }, { cause: error })
    }
    if (typeof resolved !== 'string' || resolved.trim() === '') {
      throw new GitPagesError(
        'github-auth',
        { repo },
        { cause: new Error('github.token gave an empty value') },
      )
    }
    // The cause never holds the token: fetch quotes header values in its errors, and this is logged.
    if (!TOKEN_PATTERN.test(resolved)) {
      throw new GitPagesError(
        'github-auth',
        { repo },
        {
          cause: new Error(
            'github.token has spaces, line breaks or other characters a token never has',
          ),
        },
      )
    }
    return resolved
  }

  const failure = async (response: Response): Promise<GitPagesError> => {
    const message = await messageOf(response)
    const detail = new Error(`GitHub answered ${response.status}: ${message}`)
    const { headers, status } = response
    // The secondary rate limit is a 403 that names itself in the message only.
    if (
      (status === 403 || status === 429) &&
      (headers.get('x-ratelimit-remaining') === '0' ||
        headers.has('retry-after') ||
        /rate limit/i.test(message))
    ) {
      // retry-after is seconds to wait. x-ratelimit-reset (epoch seconds) belongs to the primary
      // limit only; after a secondary limit without retry-after GitHub asks for at least a minute.
      const resetAt = headers.has('retry-after')
        ? Date.now() + Number(headers.get('retry-after')) * 1000
        : headers.get('x-ratelimit-remaining') === '0'
          ? Number(headers.get('x-ratelimit-reset')) * 1000
          : Date.now() + 60_000
      const known = Number.isFinite(resetAt) && resetAt > 0
      return new GitPagesError(
        'rate-limited',
        { time: known ? new Date(resetAt).toISOString() : 'soon' },
        {
          cause: detail,
          retryAfterSeconds: known ? Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)) : 60,
        },
      )
    }
    if (status === 401 || status === 403) {
      return new GitPagesError('github-auth', { repo }, { cause: detail })
    }
    if (status === 404) {
      return new GitPagesError('github-not-found', { branch, repo }, { cause: detail })
    }
    return new GitPagesError('upstream', {}, { cause: detail })
  }

  /** The storage for the tokens `getToken` gives; every one shares the answers cache. */
  const portFor = (getToken: () => Promise<string>): StoragePort => {
    // The token only ever goes in the Authorization header.
    const request = async (
      method: string,
      url: string,
      body?: unknown,
      accept = 'application/vnd.github+json',
    ): Promise<Response> => {
      const bearer = await getToken()
      const tokenKey = createHash('sha256').update(bearer).digest('hex').slice(0, 16)
      const key = method === 'GET' ? `${tokenKey} ${accept} ${url}` : ''
      const hit = key ? cache.get(key) : undefined
      let response: Response
      try {
        response = await doFetch(url, {
          body: body === undefined ? undefined : JSON.stringify(body),
          headers: {
            Accept: accept,
            Authorization: `Bearer ${bearer}`,
            'X-GitHub-Api-Version': '2022-11-28',
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
            ...(hit ? { 'If-None-Match': hit.etag } : {}),
          },
          method,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        })
      } catch (error) {
        throw new GitPagesError('upstream', {}, { cause: error })
      }
      if (hit && response.status === 304) {
        cache.set(key, hit)
        return new Response(hit.body, { status: 200 })
      }
      const etag = response.headers.get('etag')
      if (!key || !etag || response.status !== 200) {
        return response
      }
      const responseText = await bodyOf(() => response.text())
      if (responseText.length <= CACHE_MAX_BODY_LENGTH) {
        cache.set(key, { body: responseText, etag })
      } else {
        cache.delete(key)
      }
      return new Response(responseText, { status: 200 })
    }

    /** The JSON body of a successful answer; throws the mapped error otherwise. */
    const call = async (method: string, url: string, body?: unknown): Promise<unknown> => {
      const response = await request(method, url, body)
      if (!response.ok) {
        throw await failure(response)
      }
      return bodyOf(() => response.json())
    }

    /** After a 404: the repo or branch is wrong (`github-not-found`), or only the path is missing. */
    const confirmBranch = async (): Promise<void> => {
      if (Date.now() - branchConfirmedAt < BRANCH_CONFIRM_TTL_MS) {
        return
      }
      await headSha()
      branchConfirmedAt = Date.now()
    }

    /** `repoPath` is from the repo root, not from `dir`. */
    const readRepoFile = async (
      repoPath: string,
      ref: string,
      branchConfirmed = false,
    ): Promise<null | StoredFile> => {
      const response = await request(
        'GET',
        `${api}/contents/${encodePath(repoPath)}?ref=${encodeURIComponent(ref)}`,
        undefined,
        'application/vnd.github.object+json',
      )
      if (response.status === 404) {
        if (!branchConfirmed) {
          await confirmBranch()
        }
        return null
      }
      if (!response.ok) {
        throw await failure(response)
      }
      const body: unknown = await bodyOf(() => response.json())
      const file = asObject(body)
      if (Array.isArray(body) || (file.type && file.type !== 'file')) {
        return null
      }
      const sha = requireText(file.sha, 'sha')
      if (file.encoding === 'base64') {
        return { bytes: fromBase64(text(file.content)), sha }
      }
      // Files over 1 MB come back with `encoding: "none"`; fetch those as blobs.
      const blob = asObject(await call('GET', `${api}/git/blobs/${sha}`))
      return { bytes: fromBase64(text(blob.content)), sha }
    }

    const readFile = (relative: string, ref: string, branchConfirmed = false) =>
      readRepoFile(inRepo(relative), ref, branchConfirmed)

    /** Refuses a file that `.gitattributes` stores with Git LFS: a plain commit would write the bytes where LFS expects a pointer. */
    const assertNotLfsTracked = async (relative: string): Promise<void> => {
      const repoPath = inRepo(relative)
      const folders = repoPath.split('/').slice(0, -1)
      const dirs = ['', ...folders.map((_, index) => folders.slice(0, index + 1).join('/'))]
      const found = await Promise.all(
        dirs.map(async (folder): Promise<AttributesFile | null> => {
          const file = await readRepoFile(
            [folder, ATTRIBUTES_FILE].filter(Boolean).join('/'),
            branch,
          )
          return file ? { dir: folder, text: new TextDecoder().decode(file.bytes) } : null
        }),
      )
      const files = found.filter((file) => file !== null)
      if (isLfsTracked(repoPath, files)) {
        throw new GitPagesError('lfs-tracked', { dir: folders.join('/') || '/', path: repoPath })
      }
    }

    const headSha = async (): Promise<string> => {
      const body = asObject(await call('GET', `${api}/git/ref/heads/${encodePath(branch)}`))
      return requireText(asObject(body.object).sha, 'branch sha')
    }

    const assertExpected = async (head: string, expect: CommitInput['expect']): Promise<void> => {
      const entries = Object.entries(expect)
      const current = await Promise.all(
        entries.map(async ([relative]) => (await readFile(relative, head, true))?.sha ?? null),
      )
      if (entries.some(([, expected], index) => current[index] !== expected)) {
        throw new GitPagesError('stale')
      }
    }

    /** Whether the branch is at `commit` or a descendant of it; false too when that cannot be read. */
    const branchContains = async (commit: string, parent: string): Promise<boolean> => {
      try {
        const head = await headSha()
        if (head === commit || head === parent) {
          return head === commit
        }
        const url = `${api}/compare/${commit}...${head}?per_page=1`
        return asObject(await call('GET', url)).status === 'ahead'
      } catch {
        // Dropped on purpose: the caller reports the ref update's own error, not this one.
        return false
      }
    }

    /**
     * Points the branch at `commit`, made on `parent`, without forcing it. False when the branch
     * moved first. A lost or 5xx answer can follow an update that GitHub did apply, so the branch
     * is read back before that counts as a failure.
     */
    const updateBranch = async (commit: string, parent: string): Promise<boolean> => {
      let response: Response
      try {
        response = await request('PATCH', `${api}/git/refs/heads/${encodePath(branch)}`, {
          force: false,
          sha: commit,
        })
      } catch (error) {
        if (await branchContains(commit, parent)) {
          return true
        }
        throw error
      }
      if (response.ok || (response.status >= 500 && (await branchContains(commit, parent)))) {
        return true
      }
      if (await isRace(response, branch)) {
        return false
      }
      throw await failure(response)
    }

    return {
      async commit({ author, checkLfs, expect, files, message, quiet }) {
        if (checkLfs) {
          for (const file of files) {
            if (file.bytes) {
              await assertNotLfsTracked(file.path)
            }
          }
        }
        const blobs = new Map<string, string>()
        for (const file of files) {
          if (file.bytes) {
            const blob = await call('POST', `${api}/git/blobs`, {
              content: Buffer.from(file.bytes).toString('base64'),
              encoding: 'base64',
            })
            blobs.set(file.path, requireText(asObject(blob).sha, 'blob sha'))
          }
        }
        // For commits that change nothing on the site. A prefix, since Cloudflare Pages only reads
        // it there (GitHub Actions and Netlify read it anywhere).
        const fullMessage = quiet && skipCi ? `[skip ci] ${message}` : message

        for (let attempt = 0; attempt < RETRIES_ON_RACE; attempt++) {
          if (attempt > 0) {
            await wait(retryDelayMs(attempt))
          }
          const head = await headSha()
          await assertExpected(head, expect)
          const headCommit = asObject(await call('GET', `${api}/git/commits/${head}`))
          const tree = asObject(
            await call('POST', `${api}/git/trees`, {
              base_tree: requireText(asObject(headCommit.tree).sha, 'tree sha'),
              tree: files.map((file) => ({
                type: 'blob',
                mode: '100644',
                path: inRepo(file.path),
                sha: blobs.get(file.path) ?? null,
              })),
            }),
          )
          const created = asObject(
            await call('POST', `${api}/git/commits`, {
              author,
              message: fullMessage,
              parents: [head],
              tree: requireText(tree.sha, 'tree sha'),
            }),
          )
          const commitSha = requireText(created.sha, 'commit sha')
          // False: the branch moved since `head`, so build the commit again on the new one.
          if (await updateBranch(commitSha, head)) {
            return commitSha
          }
        }
        throw new GitPagesError('branch-busy')
      },

      kind: 'github',

      async list(relative) {
        const response = await request(
          'GET',
          `${api}/git/trees/${encodePath(branch)}:${encodePath(inRepo(relative))}`,
        )
        if (response.status === 404) {
          await confirmBranch()
          return []
        }
        if (!response.ok) {
          throw await failure(response)
        }
        return rowsOf(asObject(await bodyOf(() => response.json())).tree)
          .map(asObject)
          .filter((entry) => entry.type === 'blob')
          .map((entry) => text(entry.path))
      },

      async log(relative, limit): Promise<CommitInfo[]> {
        const query = new URLSearchParams({
          path: inRepo(relative),
          per_page: String(limit),
          sha: branch,
        })
        const response = await request('GET', `${api}/commits?${query}`)
        // 404 or 409: the ref is missing or has no commits.
        if (response.status === 404) {
          await confirmBranch()
          return []
        }
        if (response.status === 409) {
          return []
        }
        if (!response.ok) {
          throw await failure(response)
        }
        return rowsOf(await bodyOf(() => response.json()))
          .map(asObject)
          .map((row) => {
            const commit = asObject(row.commit)
            const author = asObject(commit.author)
            return {
              authorName: text(author.name),
              date: text(author.date),
              message: text(commit.message),
              sha: text(row.sha),
            }
          })
      },

      async read(relative, ref = branch) {
        // The branch only: an older commit may not have had the file.
        if (ref !== branch) {
          return readFile(relative, ref)
        }
        const hit = images.get(relative)
        const file = hit ?? (await readFile(relative, ref))
        // A hit is set again, which makes it the newest.
        if (file && (hit || isNamedByContent(relative, file.bytes))) {
          images.set(relative, file)
        }
        return file
      },

      historyProblem: () => Promise.resolve(null),

      uncommitted: () => Promise.resolve(null),
    }
  }

  return {
    ...portFor(resolveToken),
    // A view that resolves the token once and shares the answers cache; for a string token too.
    forRequest: () => {
      let pending: Promise<string> | undefined
      return portFor(() => (pending ??= resolveToken()))
    },
  }
}
