import type { Endpoint } from 'payload'

import { readPreviewDocuments } from '../server/documents.js'
import { referencedCollections } from '../shared/references.js'
import { endpointPaths } from '../shared/routes.js'
import { BOTH_KINDS, siteRoute } from './guard.js'
import { parseBodyLocale, parseReferences, readJsonBody } from './parse.js'

export const referencedDocumentEndpoints = (): Endpoint[] => [
  {
    // { locale, references: { <collection>: ids } } ->
    // { documents: { <collection>: { <id>: document } }, notPublic: { <collection>: ids } }: what this
    // user may read of the documents sections point at, and which of those visitors may not
    handler: siteRoute(
      'read',
      async ({ deps, req }) => {
        const body = await readJsonBody(req)
        const collections = referencedCollections(
          deps.options.sections.flatMap(({ fields }) => fields),
        )
        return Response.json(
          await readPreviewDocuments({
            locale: parseBodyLocale(req, body),
            payload: req.payload,
            references: parseReferences(body, collections),
            req,
          }),
        )
      },
      BOTH_KINDS,
    ),
    method: 'post',
    path: endpointPaths.documents,
  },
]
