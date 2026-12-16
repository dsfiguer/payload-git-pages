import type { Endpoint } from 'payload'

import { isAllowed } from '../access.js'
import {
  discardDraft,
  publishPage,
  saveDraft,
  schedulePage,
  unschedulePage,
} from '../pages/commands.js'
import { getVersion, listPages, listVersions, loadPage } from '../pages/queries.js'
import { endpointPaths } from '../shared/routes.js'
import { pageRoute, siteRoute } from './guard.js'
import {
  isCommitSha,
  parseExpectedDraftSha,
  parseNote,
  parsePublishAt,
  parseSaveInput,
  readJsonBody,
} from './parse.js'

/**
 * The page endpoints. Bodies and responses are JSON; failures are
 * `{ code, message, errors }` with the status of the error code.
 */
export const pageEndpoints = (): Endpoint[] => [
  {
    // { pages: [{ slug, label, status, publishAt }] }: the pages this user may read.
    handler: siteRoute('read', async ({ deps, req }) => {
      const readable: typeof deps.options.pages = []
      for (const page of deps.options.pages) {
        if (await isAllowed(deps.options, { action: 'read', page, req })) {
          readable.push(page)
        }
      }
      return Response.json({ pages: await listPages(deps, readable) })
    }),
    method: 'get',
    path: endpointPaths.pages,
  },
  {
    // PageState: content, draft, draftSha, sha, status, orphaned, updatedAt, createdAt, ...
    handler: pageRoute('read', async ({ deps, page }) => Response.json(await loadPage(deps, page))),
    method: 'get',
    path: endpointPaths.page,
  },
  {
    // { expectedSha, expectedDraftSha?, data: { sections, seo, theme? }, locale, from? } -> { draft, saved }
    handler: pageRoute('edit', async ({ actor, deps, page, req }) =>
      Response.json(
        await saveDraft(deps, page, actor, {
          ...parseSaveInput(req, await readJsonBody(req)),
          canPublish: await isAllowed(deps.options, { action: 'publish', page, req }),
        }),
      ),
    ),
    method: 'post',
    path: endpointPaths.draft,
  },
  {
    // { expectedDraftSha } -> {}
    handler: pageRoute('edit', async ({ actor, deps, page, req }) => {
      await discardDraft(deps, page, actor, {
        canPublish: await isAllowed(deps.options, { action: 'publish', page, req }),
        expectedDraftSha: parseExpectedDraftSha(await readJsonBody(req)),
      })
      return Response.json({})
    }),
    method: 'post',
    path: endpointPaths.draftDiscard,
  },
  {
    // The save body plus note? -> { saved, sha }
    handler: pageRoute('publish', async ({ actor, deps, page, req }) => {
      const body = await readJsonBody(req)
      return Response.json(
        await publishPage(deps, page, actor, {
          ...parseSaveInput(req, body),
          note: parseNote(body),
        }),
      )
    }),
    method: 'post',
    path: endpointPaths.publish,
  },
  {
    // The save body plus note? and publishAt (ISO) -> { draft }
    handler: pageRoute('publish', async ({ actor, deps, page, req }) => {
      const body = await readJsonBody(req)
      return Response.json(
        await schedulePage(deps, page, actor, {
          ...parseSaveInput(req, body),
          note: parseNote(body),
          publishAt: parsePublishAt(body),
        }),
      )
    }),
    method: 'post',
    path: endpointPaths.schedule,
  },
  {
    // { expectedDraftSha } -> { draft }
    handler: pageRoute('publish', async ({ actor, deps, page, req }) =>
      Response.json(
        await unschedulePage(deps, page, actor, {
          expectedDraftSha: parseExpectedDraftSha(await readJsonBody(req)),
        }),
      ),
    ),
    method: 'post',
    path: endpointPaths.unschedule,
  },
  {
    // { current: StoredContent | null, versions: [{ id, author, date, message }] }, newest first
    handler: pageRoute('read', async ({ deps, page }) =>
      Response.json(await listVersions(deps, page)),
    ),
    method: 'get',
    path: endpointPaths.versions,
  },
  {
    // { content: StoredContent }
    handler: pageRoute('read', async ({ deps, page, req, t }) => {
      const sha = req.routeParams?.sha
      const version = isCommitSha(sha) ? await getVersion(deps, page, sha) : null
      return version
        ? Response.json(version)
        : Response.json(
            { code: 'not-found', errors: {}, message: t('versionNotFound') },
            { status: 404 },
          )
    }),
    method: 'get',
    path: endpointPaths.version,
  },
]
