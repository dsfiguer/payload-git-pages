import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import type { UserRef } from '../types.js'

export const userRefOf = (user: PayloadRequest['user']): null | UserRef =>
  user ? { collection: user.collection, id: user.id } : null

/**
 * The user `ref` names, as Payload's own authentication loads them; null when its collection is
 * not the admin's, whose users alone can schedule, or the user is gone or unverified. `ref` comes from a file anyone with
 * the repo can edit. A database failure throws.
 */
export const loadUser = async (
  payload: Payload,
  { collection, id }: UserRef,
): Promise<PayloadRequest['user']> => {
  // A host's generated types narrow the slug; the plugin's own leave it a string.
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion
  const slug = collection as CollectionSlug
  const target = collection === payload.config.admin.user ? payload.collections[slug] : undefined
  const auth = target?.config.auth
  // An id of the other type makes some databases throw instead of finding nothing.
  const numeric = (target?.customIDType ?? payload.db.defaultIDType) === 'number'
  if (!auth || typeof id !== (numeric ? 'number' : 'string')) {
    return null
  }
  const user = await payload.findByID({
    collection: slug,
    depth: auth.depth,
    disableErrors: true,
    id,
  })
  if (!user || (auth.verify && !('_verified' in user && user._verified))) {
    return null
  }
  // oxlint-disable-next-line typescript/no-unnecessary-type-assertion, typescript/no-unsafe-type-assertion -- a document of an auth collection is a user
  return { ...user, collection } as PayloadRequest['user']
}
