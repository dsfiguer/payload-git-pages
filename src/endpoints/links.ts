import type { Endpoint } from 'payload'

import { listLinkTargets } from '../pages/linkTargets.js'
import { endpointPaths } from '../shared/routes.js'
import { BOTH_KINDS, siteRoute } from './guard.js'
import { parseLocale } from './parse.js'

export const linkEndpoints = (): Endpoint[] => [
  {
    // { targets: [{ label, url, group: 'pages' | 'other' }] } for the link field's URL picker
    handler: siteRoute(
      'read',
      async ({ deps, req }) =>
        Response.json({ targets: await listLinkTargets(deps.options, req, parseLocale(req)) }),
      BOTH_KINDS,
    ),
    method: 'get',
    path: endpointPaths.linkTargets,
  },
]
