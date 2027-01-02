import type { Author } from '../types.js'

/** A file's bytes and its git blob sha. */
export type StoredFile = { bytes: Uint8Array; sha: string }

export type CommitInfo = { authorName: string; date: string; message: string; sha: string }

/** `bytes: null` deletes the file. */
export type FileChange = { bytes: null | Uint8Array; path: string }

export type CommitInput = {
  /** Commit author; omitted: the token's owner (GitHub) or nobody (local). */
  author?: Author
  /**
   * GitHub only: refuse, with `lfs-tracked`, a written file that `.gitattributes` stores with Git
   * LFS. Local files are committed by the developer's own git, whose LFS hooks handle them.
   */
  checkLfs?: boolean
  /**
   * Path to the blob sha the caller read (null: the file must not exist). If any file differs
   * now, nothing is written and the commit fails with a `stale` GitPagesError.
   */
  expect: Record<string, null | string>
  /** Written in order: put a page file before its draft, so a crash never loses a draft's page. */
  files: FileChange[]
  message: string
  /**
   * The commit changes nothing on the live site (a draft, a schedule, an image). GitHub storage
   * then prefixes `[skip ci]` when `github.skipCi` is on.
   */
  quiet?: boolean
}

/**
 * Why there is no history to read: git cannot be used, the site is in no repository, or GitHub has
 * no usable token and the server's copy has no history of its own.
 */
export type HistoryProblem = 'git-unavailable' | 'no-repository' | 'not-connected'

/**
 * Where page files and images live. Paths are relative to the site root and come from
 * `createLayout`; the adapter adds its own base (the local root folder, or the repo and
 * `github.dir`). Failures are GitPagesErrors.
 */
export type StoragePort = {
  /**
   * GitHub only: the storage for one request to the plugin. It resolves the token once and shares
   * the answers cache with this storage. Local storage has none.
   */
  forRequest?: () => StoragePort
  /** What keeps `log` from finding any commits; null when history can be read. GitHub: always null. */
  historyProblem: () => Promise<HistoryProblem | null>
  /** Local files are saved for the developer to commit; GitHub writes real commits. */
  readonly kind: 'github' | 'local'
  /**
   * One commit, or one set of local writes: every `expect` is checked first, then the files are
   * written in order. Resolves to the commit's sha on GitHub, null for local files.
   */
  commit: (input: CommitInput) => Promise<null | string>
  /** Names of the files (not folders) in `dir`; empty when the folder is missing. */
  list: (dir: string) => Promise<string[]>
  /** The commits that changed `path`, newest first; empty when there is no history. */
  log: (path: string, limit: number) => Promise<CommitInfo[]>
  /** The file now, or at `ref` (a commit sha from `log`); null when it does not exist there. */
  read: (path: string, ref?: string) => Promise<null | StoredFile>
  /**
   * Local only: when the file differs from git's HEAD, the time it last changed. `certain` is false
   * when git cannot be used, so only the time is known. GitHub: always null, as everything saved is
   * committed.
   */
  uncommitted: (path: string) => Promise<null | { certain: boolean; date: string }>
}
