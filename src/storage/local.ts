import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { GitPagesError } from '../errors.js'
import { DRAFTS_FOLDER } from '../shared/layout.js'
import { asObject, isObject } from '../shared/objects.js'
import { blobSha } from './blobSha.js'
import type { CommitInfo, CommitInput, StoragePort, StoredFile } from './port.js'

const execFileAsync = promisify(execFile)

/**
 * Raised inside this file when git cannot be used, so callers can fall back to "no history".
 * `outsideRepository`: git works, and the root folder is in no repository.
 */
class GitUnavailable extends Error {
  constructor(readonly outsideRepository: boolean) {
    super()
  }
}

/**
 * The `GitUnavailable` for a git failure, or null when git is usable and only this command
 * failed. Git is not usable without a binary, outside a repository, in a repository it refuses
 * because another user owns it, or when the process cannot spawn at all (a git exit failure has a
 * numeric code).
 */
const gitUnavailable = (error: unknown): GitUnavailable | null => {
  const { code, stderr } = asObject(error)
  const output = typeof stderr === 'string' || Buffer.isBuffer(stderr) ? stderr.toString() : ''
  if (/not a git repository/i.test(output)) {
    return new GitUnavailable(true)
  }
  const unusable =
    !isObject(error) ||
    (typeof code !== 'number' && code !== 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') ||
    // Git before 2.37.1 says "unsafe repository".
    /dubious ownership|unsafe repository/i.test(output)
  return unusable ? new GitUnavailable(false) : null
}

const errorCode = (error: unknown): unknown => asObject(error).code

const isMissing = (error: unknown): boolean => errorCode(error) === 'ENOENT'

/** The result, or null when the file or folder does not exist. */
const orNull = async <T>(operation: Promise<T>): Promise<null | T> => {
  try {
    return await operation
  } catch (error) {
    if (isMissing(error)) {
      return null
    }
    throw error
  }
}

/** The result, or `fallback` when git cannot be used: there is no history to read. */
const orNoHistory = async <T>(operation: Promise<T>, fallback: T): Promise<T> => {
  try {
    return await operation
  } catch (error) {
    if (error instanceof GitUnavailable) {
      return fallback
    }
    throw error
  }
}

/**
 * A read-only disk becomes the `read-only` error; a permission problem on `relative` becomes
 * `write-denied`, which names the path.
 */
const writing = async (relative: string, operation: () => Promise<unknown>): Promise<void> => {
  try {
    await operation()
  } catch (error) {
    const code = errorCode(error)
    if (code === 'EROFS') {
      throw new GitPagesError('read-only', {}, { cause: error })
    }
    if (code === 'EACCES' || code === 'EPERM') {
      throw new GitPagesError('write-denied', { path: relative }, { cause: error })
    }
    throw error
  }
}

/**
 * Writes `file` whole or not at all: a temp file in the same folder (a dot name, so listings skip
 * it), renamed over it. A crash can leave a temp file behind, never a half-written `file`.
 */
const writeAtomic = async (file: string, bytes: Uint8Array): Promise<void> => {
  await mkdir(path.dirname(file), { recursive: true })
  const temporary = path.join(
    path.dirname(file),
    `.${path.basename(file)}.${randomBytes(4).toString('hex')}.tmp`,
  )
  try {
    await writeFile(temporary, bytes)
    await rename(temporary, file)
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => {})
    throw error
  }
}

const draftsIgnore = '# Drafts stay on this machine. Written by @dsfiguer/payload-git-pages.\n*\n'

/**
 * Keeps the drafts next to `file` out of git: nothing commits them, unlike on GitHub storage. The
 * pattern also covers the `.gitignore` itself, so it never shows up as a change. One that is
 * already there is left alone.
 */
const ignoreDrafts = async (file: string): Promise<void> => {
  const folder = path.dirname(file)
  if (path.basename(folder) !== DRAFTS_FOLDER) {
    return
  }
  await mkdir(folder, { recursive: true })
  try {
    await writeFile(path.join(folder, '.gitignore'), draftsIgnore, { flag: 'wx' })
  } catch (error) {
    if (errorCode(error) !== 'EEXIST') {
      throw error
    }
  }
}

/**
 * Writes to one root folder wait for each other, so a save cannot land between another save's
 * check and its write. The queue lives in this process only: two server processes writing the
 * same folder can still interleave. A lock file would fix that but would stay behind after a
 * crash and block every later save, so cross-process locking is left out on purpose.
 */
const writeQueues = new Map<string, Promise<unknown>>()

const serialized = <T>(key: string, task: () => Promise<T>): Promise<T> => {
  const run = (writeQueues.get(key) ?? Promise.resolve()).then(task)
  const tail = run.catch(() => {})
  writeQueues.set(key, tail)
  void tail.then(() => writeQueues.get(key) === tail && writeQueues.delete(key))
  return run
}

const enoughBuffer = 10 * 1024 * 1024

/**
 * Page files and images in the site's own folders, as a local admin edits them; the git CLI
 * supplies history and the "not committed" check. The admin never commits: the developer does.
 * `rootDir` null means `process.cwd()` at request time.
 */
export const createLocalStorage = ({ rootDir }: { rootDir: null | string }): StoragePort => {
  const root = (): string => rootDir ?? process.cwd()
  const absolute = (relative: string): string => path.join(root(), relative)

  const git = async (args: string[]): Promise<Buffer> => {
    try {
      // Literal: a folder such as `[locale]` or `c*` is a name, not a glob.
      const { stdout } = await execFileAsync(
        'git',
        ['--literal-pathspecs', '-C', root(), ...args],
        {
          encoding: 'buffer',
          env: { ...process.env, LC_ALL: 'C' },
          maxBuffer: enoughBuffer,
        },
      )
      return stdout
    } catch (error) {
      throw gitUnavailable(error) ?? error
    }
  }
  const gitText = async (args: string[]): Promise<string> =>
    (await git(args)).toString('utf8').trim()
  // A git command that fails for another reason, such as an unknown revision, means "not found".
  const gitTextOrNull = (args: string[]): Promise<null | string> =>
    gitText(args).catch((error: unknown) => {
      if (error instanceof GitUnavailable) {
        throw error
      }
      return null
    })
  const prefixes = new Map<string, string>()
  /** `<rev>:<path>` needs the path from the repository's top, not from the root folder. */
  const fromRepositoryTop = async (relative: string): Promise<string> => {
    let prefix = prefixes.get(root())
    if (prefix === undefined) {
      prefix = await gitText(['rev-parse', '--show-prefix'])
      prefixes.set(root(), prefix)
    }
    return [prefix, relative].filter(Boolean).join('/').replace(/\/+/g, '/')
  }

  const readAtRevision = async (relative: string, revision: string): Promise<null | StoredFile> => {
    const sha = await gitTextOrNull([
      'rev-parse',
      '--verify',
      '--quiet',
      `${revision}:${await fromRepositoryTop(relative)}`,
    ])
    return sha ? { bytes: new Uint8Array(await git(['cat-file', 'blob', sha])), sha } : null
  }

  const readWorking = async (relative: string): Promise<null | StoredFile> => {
    const bytes = await orNull(readFile(absolute(relative)))
    return bytes ? { bytes, sha: blobSha(bytes) } : null
  }

  return {
    commit: ({ expect, files }: CommitInput) =>
      serialized(root(), async () => {
        for (const [relative, expectedSha] of Object.entries(expect)) {
          if (((await readWorking(relative))?.sha ?? null) !== expectedSha) {
            throw new GitPagesError('stale')
          }
        }
        for (const { bytes, path: relative } of files) {
          await writing(relative, async () => {
            if (bytes === null) {
              await rm(absolute(relative), { force: true })
              return
            }
            await ignoreDrafts(absolute(relative))
            await writeAtomic(absolute(relative), bytes)
          })
        }
        return null
      }),

    async historyProblem() {
      try {
        await gitTextOrNull(['rev-parse', '--git-dir'])
        return null
      } catch (error) {
        if (!(error instanceof GitUnavailable)) {
          throw error
        }
        return error.outsideRepository ? 'no-repository' : 'git-unavailable'
      }
    },

    kind: 'local',

    async list(dir) {
      const entries = (await orNull(readdir(absolute(dir), { withFileTypes: true }))) ?? []
      return entries
        .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
        .map((entry) => entry.name)
    },

    log: (relative, limit) =>
      orNoHistory(
        (async (): Promise<CommitInfo[]> => {
          if (!(await gitTextOrNull(['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']))) {
            return []
          }
          // A pathspec is relative to the working directory (the root), unlike `<rev>:<path>`.
          const raw = await gitText([
            'log',
            // Else `log.showSignature` in the developer's git config puts text before each record.
            '--no-show-signature',
            '-n',
            String(limit),
            '--format=%H%x00%aI%x00%an%x00%B%x1e',
            'HEAD',
            '--',
            relative,
          ])
          return raw
            .split('\x1e')
            .map((record) => record.trim())
            .filter(Boolean)
            .map((record) => {
              const [sha = '', date = '', authorName = '', ...message] = record.split('\0')
              return { authorName, date, message: message.join('\0').trim(), sha }
            })
        })(),
        [],
      ),

    read: (relative, ref) =>
      ref === undefined ? readWorking(relative) : orNoHistory(readAtRevision(relative, ref), null),

    async uncommitted(relative) {
      const working = await readWorking(relative)
      if (!working) {
        return null
      }
      let committed: null | StoredFile = null
      let certain = true
      try {
        committed = await readAtRevision(relative, 'HEAD')
      } catch (error) {
        if (!(error instanceof GitUnavailable)) {
          throw error
        }
        certain = error.outsideRepository
      }
      // Raw bytes first (no extra process); else hash as git would store the file, with its
      // filters (core.autocrlf on Windows turns CRLF back into the committed LF).
      if (
        committed &&
        (committed.sha === working.sha ||
          committed.sha === (await orNoHistory(gitText(['hash-object', '--', relative]), null)))
      ) {
        return null
      }
      return { certain, date: (await stat(absolute(relative))).mtime.toISOString() }
    },
  }
}
