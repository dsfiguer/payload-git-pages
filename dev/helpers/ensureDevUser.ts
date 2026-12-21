import type { Payload } from 'payload'

import { devUser } from './credentials.js'

// Spec files share one database on MongoDB and PostgreSQL, so the user may already exist.
export const ensureDevUser = async (payload: Payload): Promise<void> => {
  const { totalDocs } = await payload.count({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: devUser.email } },
  })
  if (totalDocs === 0) {
    await payload.create({ collection: 'users', data: devUser, overrideAccess: true })
  }
}
