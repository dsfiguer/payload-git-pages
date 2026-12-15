import { createHash } from 'node:crypto'

/** The sha git gives a file's content, as in `git hash-object`. */
export const blobSha = (bytes: Uint8Array): string =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
