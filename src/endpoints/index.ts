import type { Endpoint } from 'payload'

import { cronEndpoints } from './cron.js'
import { referencedDocumentEndpoints } from './documents.js'
import { linkEndpoints } from './links.js'
import { mediaEndpoints } from './media.js'
import { pageEndpoints } from './pages.js'

/** Every endpoint the plugin adds, under `/api/git-pages`. Registered even when disabled; they answer 404. */
export const createEndpoints = (): Endpoint[] => [
  ...cronEndpoints(),
  ...pageEndpoints(),
  ...linkEndpoints(),
  ...referencedDocumentEndpoints(),
  ...mediaEndpoints(),
]
