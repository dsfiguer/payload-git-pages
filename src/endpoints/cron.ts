import { createHash, timingSafeEqual } from 'node:crypto'

import type { Endpoint } from 'payload'

import { GitPagesError, isGitPagesError } from '../errors.js'
import { createPageDeps } from '../pages/deps.js'
import { publishDue } from '../pages/scheduler.js'
import { endpointPaths } from '../shared/routes.js'
import { gitPagesT } from '../translations.js'
import { respond } from './guard.js'

const digest = (text: string): Buffer => createHash('sha256').update(text).digest()

/** Equal strings take the same time to compare as unequal ones, whatever their lengths. */
export const secretsMatch = (sent: string, expected: string): boolean =>
  timingSafeEqual(digest(sent), digest(expected))

const bearerToken = (header: string | null): string =>
  /^bearer +(?<token>.*)$/i.exec(header ?? '')?.groups?.token ?? ''

/**
 * `GET|POST /publish-due` with `Authorization: Bearer <schedule.secret>`: publishes every due
 * scheduled draft, in one commit on GitHub. Called by the site's scheduler, not by a user, so only the
 * secret authorizes it. GET too: Vercel's cron calls its path with GET.
 */
export const cronEndpoints = (): Endpoint[] =>
  (['get', 'post'] as const).map((method) => ({
    handler: (req) =>
      respond(req, async (runtime) => {
        const { schedule } = runtime.options
        if (!schedule) {
          throw new GitPagesError('scheduling-off')
        }
        if (!secretsMatch(bearerToken(req.headers.get('authorization')), schedule.secret)) {
          throw new GitPagesError('bad-secret')
        }
        try {
          return Response.json(
            await publishDue(
              createPageDeps(runtime, req.payload, { hookRequest: req }),
              runtime.clock(),
            ),
          )
        } catch (error) {
          if (isGitPagesError(error) && error.code === 'stale') {
            // The usual message says "since you opened it", which means nothing to a scheduler.
            return Response.json(
              {
                code: error.code,
                errors: {},
                message: gitPagesT(req.t)('publishChangedWhileRunning'),
              },
              { status: error.status },
            )
          }
          throw error
        }
      }),
    method,
    path: endpointPaths.publishDue,
  }))
