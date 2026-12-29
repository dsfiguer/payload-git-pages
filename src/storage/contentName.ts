import { createHash } from 'node:crypto'

/** The name an uploaded image gets before its extension: the start of its bytes' sha256. */
export const contentNameOf = (bytes: Uint8Array): string =>
  createHash('sha256').update(bytes).digest('hex').slice(0, 16)
