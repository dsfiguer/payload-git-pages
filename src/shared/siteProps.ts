import type { ReactNode } from 'react'

import type { GlobalContent, GlobalDefinition, PageContent, PageDefinition } from '../types.js'

/**
 * What the `Page` of `createSite` takes and `GitPage` renders it with. All but `children` comes
 * from `loadPage` and is plain data, so a server component can pass it on.
 */
export type SitePageProps = {
  /** Shown above the sections, inside the layout. */
  children?: ReactNode
  content: PageContent
  page: PageDefinition
}

/** What the `Global` of `createSite` takes and `GitGlobal` renders it with. */
export type SiteGlobalProps = {
  content: GlobalContent
  global: GlobalDefinition
}
