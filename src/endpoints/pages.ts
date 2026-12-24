import type { Endpoint } from 'payload'

import { accessArgs, isAllowed } from '../access.js'
import {
  discardDraft,
  publishPage,
  saveDraft,
  schedulePage,
  unschedulePage,
} from '../pages/commands.js'
import { documentsOf, previewSlugOf } from '../pages/deps.js'
import { getVersion, listDocuments, listVersions, loadPage } from '../pages/queries.js'
import { isPreviewReachable } from '../pages/reachable.js'
import { documentPaths } from '../shared/routes.js'
import type { DocumentKind } from '../types.js'
import { pageRoute, siteRoute } from './guard.js'
import {
  isCommitSha,
  parseExpectedDraftSha,
  parseLocale,
  parseNote,
  parsePublishAt,
  parseSaveInput,
  readJsonBody,
} from './parse.js'

/**
 * The endpoints of pages (`kind` 'page', under `/pages`) or of globals (under `/globals`),
 * which behave the same. Bodies and responses are JSON; failures are `{ code, message, errors }`
 * with the status of the error code.
 */
const documentEndpoints = (kind: DocumentKind): Endpoint[] => {
  const endpointPaths = documentPaths(kind)
  const route = (
    actions: Parameters<typeof pageRoute>[1],
    handle: Parameters<typeof pageRoute>[2],
  ) => pageRoute(kind, actions, handle)
  return [
    {
      // { pages: [{ slug, label, status, publishAt }] } (`globals` for globals): the ones this user may read.
      handler: siteRoute(
        'read',
        async ({ deps, req }) => {
          const readable = []
          for (const page of documentsOf(deps.options)) {
            if (
              page.kind === kind &&
              (await isAllowed(deps.options, accessArgs('read', page, req)))
            ) {
              readable.push(page)
            }
          }
          const items = await listDocuments(deps, kind, readable)
          return Response.json(kind === 'page' ? { pages: items } : { globals: items })
        },
        [kind],
      ),
      method: 'get',
      path: endpointPaths.list,
    },
    {
      // PageState: content, draft, draftSha, sha, status, orphaned, updatedAt, createdAt, ...
      handler: route(['read'], async ({ deps, page }) => Response.json(await loadPage(deps, page))),
      method: 'get',
      path: endpointPaths.document,
    },
    {
      // ?locale= -> { reachable }: whether this server gets the page the preview shows.
      handler: route(['read'], async ({ page, req, runtime }) => {
        const url = runtime.options.preview.url?.({
          locale: parseLocale(req),
          slug: previewSlugOf(page),
        })
        return Response.json({
          reachable: await isPreviewReachable(url ?? null, runtime.fetch),
        })
      }),
      method: 'get',
      path: endpointPaths.reachable,
    },
    {
      // { expectedSha, expectedDraftSha?, data: { order?, sections, seo, theme? }, locale, from? } -> { draft, saved }
      handler: route(['edit'], async ({ actor, deps, page, req }) =>
        Response.json(
          await saveDraft(deps, page, actor, {
            ...parseSaveInput(req, await readJsonBody(req), kind),
            canPublish: await isAllowed(deps.options, accessArgs('publish', page, req)),
          }),
        ),
      ),
      method: 'post',
      path: endpointPaths.draft,
    },
    {
      // { expectedDraftSha } -> {}
      handler: route(['edit'], async ({ actor, deps, page, req }) => {
        await discardDraft(deps, page, actor, {
          canPublish: await isAllowed(deps.options, accessArgs('publish', page, req)),
          expectedDraftSha: parseExpectedDraftSha(await readJsonBody(req)),
        })
        return Response.json({})
      }),
      method: 'post',
      path: endpointPaths.draftDiscard,
    },
    {
      // The save body plus note? -> { saved, sha }
      handler: route(['edit', 'publish'], async ({ actor, deps, page, req }) => {
        const body = await readJsonBody(req)
        return Response.json(
          await publishPage(deps, page, actor, {
            ...parseSaveInput(req, body, kind),
            note: parseNote(body),
          }),
        )
      }),
      method: 'post',
      path: endpointPaths.publish,
    },
    {
      // The save body plus note? and publishAt (ISO) -> { draft }
      handler: route(['edit', 'publish'], async ({ actor, deps, page, req }) => {
        const body = await readJsonBody(req)
        return Response.json(
          await schedulePage(deps, page, actor, {
            ...parseSaveInput(req, body, kind),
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
      handler: route(['publish'], async ({ actor, deps, page, req }) =>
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
      // VersionListing
      handler: route(['read'], async ({ deps, page }) =>
        Response.json(await listVersions(deps, page)),
      ),
      method: 'get',
      path: endpointPaths.versions,
    },
    {
      // { content: StoredContent }
      handler: route(['read'], async ({ deps, page, req, t }) => {
        const sha = req.routeParams?.sha
        const version = isCommitSha(sha) ? await getVersion(deps, page, sha) : null
        return version?.content
          ? Response.json(version)
          : Response.json(
              {
                code: 'not-found',
                errors: {},
                message: t(version ? 'versionUnreadable' : 'versionNotFound'),
              },
              { status: 404 },
            )
      }),
      method: 'get',
      path: endpointPaths.version,
    },
  ]
}

export const pageEndpoints = (): Endpoint[] => [
  ...documentEndpoints('page'),
  ...documentEndpoints('global'),
]
