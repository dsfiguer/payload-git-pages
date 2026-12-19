import type { Endpoint, PayloadRequest } from 'payload'

import { GitPagesError } from '../errors.js'
import { listLinkTargets } from '../pages/linkTargets.js'
import { localeCodes } from '../shared/locales.js'
import { endpointPaths } from '../shared/routes.js'
import { BOTH_KINDS, siteRoute } from './guard.js'

/** `?locale=`: a locale code; the default locale when missing; null without localization. */
const parseLocale = (req: PayloadRequest): null | string => {
  const { localization } = req.payload.config
  const codes = localeCodes(localization)
  if (!localization || codes.length === 0) {
    return null
  }
  const requested = req.searchParams.get('locale')
  if (requested === null) {
    return localization.defaultLocale
  }
  if (!codes.includes(requested)) {
    throw new GitPagesError('bad-request')
  }
  return requested
}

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
