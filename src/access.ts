import type { PayloadRequest } from 'payload'

import { GitPagesError } from './errors.js'
import type { AccessArgs, ResolvedOptions } from './options.js'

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

/** The admin gate, then the `access` option, which can only narrow it. */
export const canAccess = async (options: ResolvedOptions, args: AccessArgs): Promise<boolean> =>
  (await isAdminUser(args.req)) && (options.access ? await options.access(args) : true)

/** 401 without an admin user, 403 when the `access` option refuses. */
export const requireAccess = async (
  options: ResolvedOptions,
  args: AccessArgs,
): Promise<void> => {
  await requireAdminUser(args.req)
  if (options.access && !(await options.access(args))) {
    throw new GitPagesError('forbidden')
  }
}
