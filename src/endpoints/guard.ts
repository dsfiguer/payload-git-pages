import type { PayloadHandler, PayloadRequest } from 'payload'

import { accessArgs, isAllowed, requireAdminUser, requireAllowed } from '../access.js'
import { errorResponse, GitPagesError, isGitPagesError } from '../errors.js'
import type { AccessAction } from '../options.js'
import { type Actor, actorOf, createPageDeps, documentsOf, type PageDeps } from '../pages/deps.js'
import { getRuntime, type Runtime } from '../runtime.js'
import { type GitPagesT, gitPagesT } from '../translations.js'
import type { DocumentKind, SiteDocument } from '../types.js'

export type RouteContext<Page extends SiteDocument | null> = {
  actor: Actor
  deps: PageDeps
  page: Page
  req: PayloadRequest
  runtime: Runtime
  t: GitPagesT
}

/** The response of a GitPagesError in the request's language. */
export const failure = (req: PayloadRequest, error: GitPagesError): Response =>
  errorResponse(error, gitPagesT(req.t))

/**
 * Turns the errors a handler throws into responses; others are left to Payload. Disabled
 * plugin: 404 before anything else.
 */
export const respond = async (
  req: PayloadRequest,
  run: (runtime: Runtime) => Promise<Response>,
): Promise<Response> => {
  try {
    const runtime = getRuntime(req.payload.config)
    if (runtime.options.disabled) {
      throw new GitPagesError('disabled')
    }
    return await run(runtime)
  } catch (error) {
    if (isGitPagesError(error)) {
      return failure(req, error)
    }
    throw error
  }
}

const guarded =
  <Page extends SiteDocument | null>(
    actions: readonly AccessAction[],
    resolvePage: (runtime: Runtime, req: PayloadRequest) => Page,
    handle: (context: RouteContext<Page>) => Promise<Response>,
    kinds: readonly DocumentKind[] = ['page'],
  ): PayloadHandler =>
  (req) =>
    respond(req, async (runtime) => {
      await requireAdminUser(req)
      const page = resolvePage(runtime, req)
      for (const action of actions) {
        if (page) {
          await requireAllowed(runtime.options, accessArgs(action, page, req))
          continue
        }
        // Not tied to a page or global: one kind that `access` allows is enough.
        const base = accessArgs(action, null, req)
        const allowed = await Promise.all(
          kinds.map((kind) => isAllowed(runtime.options, { ...base, kind })),
        )
        if (!allowed.includes(true)) {
          throw new GitPagesError('forbidden')
        }
      }
      return handle({
        actor: actorOf(req.user),
        deps: createPageDeps(runtime, req.payload, req),
        page,
        req,
        runtime,
        t: gitPagesT(req.t),
      })
    })

/**
 * A route under `:slug` of pages or of globals: 401 without an admin user, 404 for an unknown
 * slug, 403 unless `access` allows every one of `actions`.
 */
export const pageRoute = (
  kind: DocumentKind,
  actions: readonly AccessAction[],
  handle: (context: RouteContext<SiteDocument>) => Promise<Response>,
): PayloadHandler =>
  guarded(
    actions,
    ({ options }, req) => {
      const slug = req.routeParams?.slug
      const page = documentsOf(options).find(
        (candidate) => candidate.kind === kind && candidate.slug === slug,
      )
      if (!page) {
        throw new GitPagesError('not-found', { slug: typeof slug === 'string' ? slug : '' })
      }
      return page
    },
    handle,
  )

/** For a `siteRoute` that serves the editors of pages and of globals. */
export const BOTH_KINDS: readonly DocumentKind[] = ['page', 'global']

/**
 * A route not tied to a page or global. `access` is asked with `page` null for each of `kinds`
 * (pages only by default; images and link targets pass both) and one yes is enough.
 */
export const siteRoute = (
  action: AccessAction,
  handle: (context: RouteContext<null>) => Promise<Response>,
  kinds: readonly DocumentKind[] = ['page'],
): PayloadHandler => guarded([action], () => null, handle, kinds)
