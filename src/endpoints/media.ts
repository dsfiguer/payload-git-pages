import type { Endpoint } from 'payload'

import { GitPagesError } from '../errors.js'
import { formatSize, isContentHashName, listMedia, readMedia, uploadImage } from '../pages/media.js'
import { endpointPaths } from '../shared/routes.js'
import { BOTH_KINDS, siteRoute } from './guard.js'
import { hasUploadContentType, readBody } from './parse.js'

export const mediaEndpoints = (): Endpoint[] => [
  {
    // { files: string[] }: image file names, sorted
    handler: siteRoute(
      'read',
      async ({ deps }) => Response.json({ files: await listMedia(deps) }),
      BOTH_KINDS,
    ),
    method: 'get',
    path: endpointPaths.media,
  },
  {
    // The image file is the raw request body, sent as image/* or application/octet-stream -> { src, width, height }
    handler: siteRoute(
      'edit',
      async ({ actor, deps, req }) => {
        if (!hasUploadContentType(req)) {
          throw new GitPagesError('bad-image')
        }
        const { maxBytes } = deps.options.media
        const bytes = await readBody(req, maxBytes)
        if (!bytes) {
          throw new GitPagesError('too-large', { size: formatSize(maxBytes) })
        }
        return Response.json(await uploadImage(deps, actor, bytes))
      },
      BOTH_KINDS,
    ),
    method: 'post',
    path: endpointPaths.media,
  },
  {
    // The admin shows images from here: on GitHub the site has them only once it has rebuilt.
    handler: siteRoute(
      'read',
      async ({ deps, req, t }) => {
        const name = req.routeParams?.file
        const image = typeof name === 'string' ? await readMedia(deps, name) : null
        if (!image) {
          return Response.json(
            { code: 'not-found', errors: {}, message: t('imageNotFound') },
            { status: 404 },
          )
        }
        return new Response(image.bytes.slice(), {
          headers: {
            'Cache-Control': isContentHashName(image.filename)
              ? 'private, max-age=31536000, immutable'
              : 'private, no-cache',
            'Content-Type': image.contentType,
            'X-Content-Type-Options': 'nosniff',
          },
        })
      },
      BOTH_KINDS,
    ),
    method: 'get',
    path: endpointPaths.mediaFile,
  },
]
