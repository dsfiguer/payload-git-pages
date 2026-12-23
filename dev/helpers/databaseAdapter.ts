import path from 'node:path'

import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import type { DatabaseAdapterObj } from 'payload'

import { temporaryDirectory } from './temporaryDirectory.js'

/**
 * The adapter for the database the tests run on. A spec with collections of its own names a
 * `postgresSchema`: the specs share one PostgreSQL database, and Payload's schema push fails when
 * the next spec has to drop those collections' tables.
 */
export const databaseAdapter = ({
  postgresSchema,
}: { postgresSchema?: string } = {}): DatabaseAdapterObj => {
  const uri = process.env.DATABASE_URI
  if (uri?.startsWith('mongodb')) {
    // Writing while indexes are still being built fails with "catalog changes".
    return mongooseAdapter({ ensureIndexes: true, url: uri })
  }
  if (uri?.startsWith('postgres')) {
    return postgresAdapter({ pool: { connectionString: uri }, schemaName: postgresSchema })
  }
  const temporaryFile = path.join(temporaryDirectory, 'payload.db')
  return sqliteAdapter({ client: { url: uri || `file:${temporaryFile}` } })
}
