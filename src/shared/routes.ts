/**
 * Every URL the plugin serves, in one place. The server registers `endpointPaths`; the admin
 * and the site build URLs with `createApiUrls` and `createAdminUrls`, so they cannot drift.
 */

import type { DocumentKind } from '../types.js'

/** Endpoint paths relative to Payload's API route, with `:param` placeholders. */
export const endpointPaths = {
  documents: '/git-pages/documents',
  linkTargets: '/git-pages/link-targets',
  media: '/git-pages/media',
  mediaFile: '/git-pages/media/:file',
  publishDue: '/git-pages/publish-due',
} as const

const documentSegments: Record<DocumentKind, string> = { global: 'globals', page: 'pages' }

export type DocumentPaths = Record<
  | 'document'
  | 'draft'
  | 'draftDiscard'
  | 'list'
  | 'publish'
  | 'reachable'
  | 'schedule'
  | 'unschedule'
  | 'version'
  | 'versions',
  string
>

/** The endpoint paths of pages (`/git-pages/pages/...`) or of globals (`/git-pages/globals/...`). */
export const documentPaths = (kind: DocumentKind): DocumentPaths => {
  const list = `/git-pages/${documentSegments[kind]}`
  const document = `${list}/:slug`
  return {
    document,
    draft: `${document}/draft`,
    draftDiscard: `${document}/draft/discard`,
    list,
    publish: `${document}/publish`,
    reachable: `${document}/reachable`,
    schedule: `${document}/schedule`,
    unschedule: `${document}/unschedule`,
    version: `${document}/versions/:sha`,
    versions: `${document}/versions`,
  }
}

/** Admin view paths relative to Payload's admin route. */
export const adminViewPaths = {
  editor: '/site-pages/:slug',
  list: '/site-pages',
} as const

const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '')

const fill = (pattern: string, params: Record<string, string>): string =>
  pattern.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''))

const withLocale = (url: string, locale: null | string | undefined): string =>
  locale ? `${url}?locale=${encodeURIComponent(locale)}` : url

type DocumentRef = { kind: DocumentKind; slug: string }

export type ApiUrls = ReturnType<typeof createApiUrls>

/** `apiRoute` is Payload's `routes.api` (`/api`), or a full origin plus it. */
export const createApiUrls = (apiRoute: string) => {
  const base = withoutTrailingSlash(apiRoute)
  const at = (pattern: string, params: Record<string, string> = {}): string =>
    `${base}${fill(pattern, params)}`
  const ofDocument = (
    name: keyof DocumentPaths,
    { kind, slug }: DocumentRef,
    params: Record<string, string> = {},
  ): string => at(documentPaths(kind)[name], { slug, ...params })
  return {
    documents: (): string => at(endpointPaths.documents),
    draft: (page: DocumentRef): string => ofDocument('draft', page),
    draftDiscard: (page: DocumentRef): string => ofDocument('draftDiscard', page),
    linkTargets: (locale?: null | string): string =>
      withLocale(at(endpointPaths.linkTargets), locale),
    media: (): string => at(endpointPaths.media),
    mediaFile: (file: string): string => at(endpointPaths.mediaFile, { file }),
    page: (page: DocumentRef): string => ofDocument('document', page),
    pages: (kind: DocumentKind): string => at(documentPaths(kind).list),
    publish: (page: DocumentRef): string => ofDocument('publish', page),
    publishDue: (): string => at(endpointPaths.publishDue),
    reachable: (page: DocumentRef, locale?: null | string): string =>
      withLocale(ofDocument('reachable', page), locale),
    schedule: (page: DocumentRef): string => ofDocument('schedule', page),
    unschedule: (page: DocumentRef): string => ofDocument('unschedule', page),
    version: (page: DocumentRef, sha: string): string => ofDocument('version', page, { sha }),
    versions: (page: DocumentRef): string => ofDocument('versions', page),
  }
}

export type AdminUrls = ReturnType<typeof createAdminUrls>

/** `adminRoute` is Payload's `routes.admin` (`/admin`). */
export const createAdminUrls = (adminRoute: string) => {
  const base = withoutTrailingSlash(adminRoute)
  return {
    editor: (slug: string): string => `${base}${fill(adminViewPaths.editor, { slug })}`,
    list: (): string => `${base}${adminViewPaths.list}`,
  }
}
