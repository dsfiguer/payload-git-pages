/**
 * Every URL the plugin serves, in one place. The server registers `endpointPaths`; the admin
 * and the site build URLs with `createApiUrls` and `createAdminUrls`, so they cannot drift.
 */

/** Endpoint paths relative to Payload's API route, with `:param` placeholders. */
export const endpointPaths = {
  draft: '/git-pages/pages/:slug/draft',
  draftDiscard: '/git-pages/pages/:slug/draft/discard',
  linkTargets: '/git-pages/link-targets',
  media: '/git-pages/media',
  mediaFile: '/git-pages/media/:file',
  page: '/git-pages/pages/:slug',
  pages: '/git-pages/pages',
  publish: '/git-pages/pages/:slug/publish',
  publishDue: '/git-pages/publish-due',
  schedule: '/git-pages/pages/:slug/schedule',
  unschedule: '/git-pages/pages/:slug/unschedule',
  version: '/git-pages/pages/:slug/versions/:sha',
  versions: '/git-pages/pages/:slug/versions',
} as const

/** Admin view paths relative to Payload's admin route. */
export const adminViewPaths = {
  editor: '/site-pages/:slug',
  list: '/site-pages',
} as const

const withoutTrailingSlash = (url: string): string => url.replace(/\/+$/, '')

const fill = (pattern: string, params: Record<string, string>): string =>
  pattern.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ''))

export type ApiUrls = ReturnType<typeof createApiUrls>

/** `apiRoute` is Payload's `routes.api` (`/api`), or a full origin plus it. */
export const createApiUrls = (apiRoute: string) => {
  const base = withoutTrailingSlash(apiRoute)
  const at = (pattern: string, params: Record<string, string> = {}): string =>
    `${base}${fill(pattern, params)}`
  return {
    draft: (slug: string): string => at(endpointPaths.draft, { slug }),
    draftDiscard: (slug: string): string => at(endpointPaths.draftDiscard, { slug }),
    linkTargets: (locale?: null | string): string =>
      `${at(endpointPaths.linkTargets)}${locale ? `?locale=${encodeURIComponent(locale)}` : ''}`,
    media: (): string => at(endpointPaths.media),
    mediaFile: (file: string): string => at(endpointPaths.mediaFile, { file }),
    page: (slug: string): string => at(endpointPaths.page, { slug }),
    pages: (): string => at(endpointPaths.pages),
    publish: (slug: string): string => at(endpointPaths.publish, { slug }),
    publishDue: (): string => at(endpointPaths.publishDue),
    schedule: (slug: string): string => at(endpointPaths.schedule, { slug }),
    unschedule: (slug: string): string => at(endpointPaths.unschedule, { slug }),
    version: (slug: string, sha: string): string => at(endpointPaths.version, { sha, slug }),
    versions: (slug: string): string => at(endpointPaths.versions, { slug }),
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
