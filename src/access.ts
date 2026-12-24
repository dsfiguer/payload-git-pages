import type { PayloadRequest } from 'payload'

import { GitPagesError } from './errors.js'
import type { AccessAction, AccessArgs, ResolvedOptions } from './options.js'
import type { SiteDocument } from './types.js'

/**
 * Payload's own admin panel gate (`canAccessAdmin` in payload's auth/getAccessResults.js): a user
 * of the admin user collection that passes that collection's `access.admin`, when it has one.
 */
export const isAdminUser = async (req: PayloadRequest): Promise<boolean> => {
  const { payload, user } = req
  if (!user || user.collection !== payload.config.admin.user) {
    return false
  }
  const adminAccess = payload.collections[user.collection]?.config.access?.admin
  return adminAccess ? await adminAccess({ req }) : true
}

/** 401 unless the request's user passes the admin gate. */
export const requireAdminUser = async (req: PayloadRequest): Promise<void> => {
  if (!(await isAdminUser(req))) {
    throw new GitPagesError('unauthorized')
  }
}

/** The arguments the `access` option gets for `page`; null for requests not tied to a page or global. */
export const accessArgs = (
  action: AccessAction,
  page: null | SiteDocument,
  req: PayloadRequest,
): AccessArgs => ({ action, kind: page?.kind ?? 'page', page, req })

/**
 * What the `access` option says; true without one. It does not check the admin gate. Only `true`
 * allows: a query, as Payload's own access functions may return, does not.
 */
export const isAllowed = async (options: ResolvedOptions, args: AccessArgs): Promise<boolean> => {
  if (!options.access) {
    return true
  }
  const answer: unknown = await options.access(args)
  return answer === true
}

/** The admin gate, then the `access` option, which can only narrow it. */
export const canAccess = async (options: ResolvedOptions, args: AccessArgs): Promise<boolean> =>
  (await isAdminUser(args.req)) && (await isAllowed(options, args))

/** 403 when the `access` option refuses; the caller has already passed `requireAdminUser`. */
export const requireAllowed = async (options: ResolvedOptions, args: AccessArgs): Promise<void> => {
  if (!(await isAllowed(options, args))) {
    throw new GitPagesError('forbidden')
  }
}
