import { createLocalReq, type Payload, type PayloadRequest } from 'payload'

import { accessArgs, canAccess, isAllowed } from '../access.js'
import type { CommitAuthorFunction, ResolvedOptions } from '../options.js'
import type { FieldEngine, RequestContext } from '../payload/fieldEngine.js'
import type { Runtime } from '../runtime.js'
import { createLayout, type Layout } from '../shared/layout.js'
import { localeCodes } from '../shared/locales.js'
import { asObject, isObject, kindOf } from '../shared/objects.js'
import { createLocalStorage } from '../storage/local.js'
import type { StoragePort } from '../storage/port.js'
import { createReadableStorage, type GitHubProblem } from '../storage/readable.js'
import type { Author, DocumentKind, Localization, SiteDocument, UserRef } from '../types.js'
import { loadUser } from './users.js'

/** `payload.config.sharp`, the image library the host passed to Payload. */
export type SharpDependency = NonNullable<Payload['config']['sharp']>

/** What the page services run on; every service takes it as its first argument. */
export type PageDeps = {
  /**
   * Runs `hooks.afterPublish` for a page or global just published. `sha` is the commit's sha on
   * GitHub, null for local files. Never throws: a failing hook is logged.
   */
  afterPublish: (published: {
    kind: DocumentKind
    sha: null | string
    slug: string
  }) => Promise<void>
  clock: () => Date
  engine: FieldEngine
  /**
   * Why what was read so far is the server's copy and not GitHub's; null while GitHub answers, on
   * local storage and without `reading`.
   */
  githubProblem: () => GitHubProblem | null
  layout: Layout
  localization: Localization
  /** The stored user `ref` names, or null when there is none to validate as; see `loadUser`. */
  loadUser: (ref: UserRef) => Promise<PayloadRequest['user']>
  /**
   * Logs that a scheduled page or global was left alone because checking it threw: an access
   * function, or a field's validate or hook.
   */
  logCheckFailure: (page: Pick<SiteDocument, 'kind' | 'slug'>, error: unknown) => void
  /** Logs that publish-due put a page or global live on local files but kept its draft. */
  logDraftLeft: (page: Pick<SiteDocument, 'kind' | 'slug'>, error: unknown) => void
  /** Logs that publish-due could not write a page or global. */
  logWriteFailure: (page: Pick<SiteDocument, 'kind' | 'slug'>, error: unknown) => void
  /**
   * Whether `user` may publish `page` now, as the publish and schedule endpoints require: the
   * admin panel's gate, then `access` for both `edit` and `publish`. A throwing access function
   * throws.
   */
  mayPublish: (page: SiteDocument, user: NonNullable<PayloadRequest['user']>) => Promise<boolean>
  options: ResolvedOptions
  /**
   * The request's language and user, for Payload's validation messages and field hooks; none for
   * the scheduler, which validates each draft as the user who scheduled it.
   */
  request: RequestContext | undefined
  sharp: SharpDependency | null
  storage: StoragePort
}

/** Every page, then every global, each with its kind. */
export const documentsOf = (options: ResolvedOptions): SiteDocument[] => [
  ...options.pages.map((page): SiteDocument => ({ ...page, kind: 'page' })),
  ...options.globals.map((global): SiteDocument => ({ ...global, kind: 'global' })),
]

/** The page or global with `slug`; slugs are unique across both. */
export const findDocument = (options: ResolvedOptions, slug: unknown): SiteDocument | undefined =>
  documentsOf(options).find((candidate) => candidate.slug === slug)

/** The page slug the preview shows: the page's own, or a global's preview page. */
export const previewSlugOf = (document: SiteDocument): string =>
  document.kind === 'global' ? (document.previewPage ?? document.slug) : document.slug

/** The requests a `PageDeps` is made for. */
export type PageDepsRequests = {
  /** The request the action runs in, which `hooks.afterPublish` receives; without it the hook does not run. */
  hookRequest?: PayloadRequest
  /** Nothing will be saved, so without a usable GitHub token the server's copy may be read instead. */
  reading?: boolean
  /** Supplies the language and user for validation. */
  validationRequest?: Pick<PayloadRequest, 'i18n' | 'user'>
}

/** The last GitHub problem logged per runtime: every view meets it again, the log needs it once. */
const loggedProblems = new WeakMap<Runtime, string>()

const logGitHubProblem = (runtime: Runtime, payload: Payload, error: unknown): void => {
  const { cause, message } = error instanceof Error ? error : new Error(String(error))
  const problem = `${message} ${String(cause)}`
  if (loggedProblems.get(runtime) === problem) {
    return
  }
  loggedProblems.set(runtime, problem)
  payload.logger.warn({
    err: cause ?? error,
    msg: `[@dsfiguer/payload-git-pages] ${message} Until then the admin is view-only and shows the content files on this server.`,
  })
}

/** The storage for one request; `forRequest` exists on GitHub storage only. */
const storageOf = (
  runtime: Runtime,
  payload: Payload,
  reading: boolean,
): Pick<PageDeps, 'githubProblem' | 'storage'> => {
  const { options, storage } = runtime
  if (storage.kind !== 'github') {
    return { githubProblem: () => null, storage }
  }
  const github = storage.forRequest?.() ?? storage
  if (!reading) {
    return { githubProblem: () => null, storage: github }
  }
  const readable = createReadableStorage({
    github,
    onProblem: (error) => logGitHubProblem(runtime, payload, error),
    repo: options.github?.repo ?? '',
    serverCopy: createLocalStorage({ rootDir: options.rootDir }),
  })
  return { githubProblem: readable.problem, storage: readable.storage }
}

export const createPageDeps = (
  runtime: Runtime,
  payload: Payload,
  { hookRequest, reading = false, validationRequest }: PageDepsRequests = {},
): PageDeps => ({
  afterPublish: async ({ kind, sha, slug }) => {
    const { afterPublish } = runtime.options.hooks
    if (!afterPublish || !hookRequest) {
      return
    }
    const { localization } = payload.config
    try {
      await afterPublish({
        kind,
        locales: localization ? localeCodes(localization) : null,
        req: hookRequest,
        sha,
        slug,
      })
    } catch (error) {
      payload.logger.error({
        err: error,
        msg: `[@dsfiguer/payload-git-pages] hooks.afterPublish threw for ${kind} "${slug}". The publish went through.`,
      })
    }
  },
  clock: runtime.clock,
  engine: runtime.engineFor(payload),
  layout: createLayout({
    contentDir: runtime.options.contentDir,
    globalsDir: runtime.options.globalsDir,
    mediaDir: runtime.options.media.dir,
  }),
  localization: payload.config.localization,
  loadUser: (ref) => loadUser(payload, ref),
  logCheckFailure: ({ kind, slug }, error) => {
    payload.logger.error({
      err: error,
      msg: `[@dsfiguer/payload-git-pages] Checking the scheduled ${kind} "${slug}" threw. It was not published; the next publish-due run tries again.`,
    })
  },
  logDraftLeft: ({ kind, slug }, error) => {
    payload.logger.error({
      err: error,
      msg: `[@dsfiguer/payload-git-pages] The scheduled ${kind} "${slug}" went live, but its draft could not be removed. The next publish-due run tries again.`,
    })
  },
  logWriteFailure: ({ kind, slug }, error) => {
    payload.logger.error({
      err: error,
      msg: `[@dsfiguer/payload-git-pages] Writing the scheduled ${kind} "${slug}" failed. The next publish-due run tries again.`,
    })
  },
  mayPublish: async (page, user) => {
    const req = await createLocalReq({ user }, payload)
    return (
      (await canAccess(runtime.options, accessArgs('edit', page, req))) &&
      (await isAllowed(runtime.options, accessArgs('publish', page, req)))
    )
  },
  options: runtime.options,
  request: validationRequest
    ? { i18n: validationRequest.i18n, user: validationRequest.user }
    : undefined,
  sharp: payload.config.sharp ?? null,
  ...storageOf(runtime, payload, reading),
})

/** Who performs an action: `name` goes into the draft file, `author` into the commit. */
export type Actor = { author: Author | undefined; name: string }

const isFilled = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== ''

/** What `github.author` returned, as a commit author; undefined commits as the token's owner. */
const configuredAuthor = (
  commitAuthor: CommitAuthorFunction,
  user: PayloadRequest['user'],
  warn: (message: string) => void,
): Author | undefined => {
  let author: unknown
  try {
    author = commitAuthor({ user })
  } catch (error) {
    warn(
      `[@dsfiguer/payload-git-pages] github.author threw: ${error instanceof Error ? error.message : String(error)}. Committing as the token's owner.`,
    )
    return undefined
  }
  if (author === null) {
    return undefined
  }
  if (isObject(author) && isFilled(author.name) && isFilled(author.email)) {
    return { email: author.email, name: author.name }
  }
  warn(
    `[@dsfiguer/payload-git-pages] github.author returned ${kindOf(author)}, not { name, email } with both filled in or null. Committing as the token's owner.`,
  )
  return undefined
}

/**
 * `name` is the user's name, else the local part of their email, else ''. `author` is what
 * `commitAuthor` returns for the user when it is set, else the user's name and email; a user
 * without an email has none.
 */
export const actorOf = (
  user: PayloadRequest['user'],
  commitAuthor: CommitAuthorFunction | null = null,
  warn: (message: string) => void = () => {},
): Actor => {
  const { email, name } = asObject(user)
  const address = isFilled(email) ? email : null
  const displayName = isFilled(name) ? name : (address?.split('@')[0] ?? '')
  return {
    author: commitAuthor
      ? configuredAuthor(commitAuthor, user, warn)
      : address
        ? { email: address, name: displayName }
        : undefined,
    name: displayName,
  }
}
