import type { ComponentType, ReactNode } from 'react'

import { getRuntime } from '../runtime.js'
import type { SiteGlobalProps, SitePageProps } from '../shared/siteProps.js'
import { loadGlobal, type LoadGlobalArgs, loadPage, type LoadPageArgs } from './load.js'

export type GitPageProps = LoadPageArgs & {
  /** Shown above the sections, inside the layout. */
  children?: ReactNode
  /** The `Page` of `createSite`, exported from the site's `'use client'` file. */
  render: ComponentType<SitePageProps>
}

export type GitGlobalProps = LoadGlobalArgs & {
  /** The `Global` of `createSite`, exported from the site's `'use client'` file. */
  render: ComponentType<SiteGlobalProps>
}

const unknownSlug = (
  component: string,
  kind: 'global' | 'page',
  slug: string,
  known: readonly { slug: string }[],
): Error =>
  new Error(
    `[@dsfiguer/payload-git-pages] ${component}: no ${kind} "${slug}". ${
      known.length > 0
        ? `Use one of: ${known.map((each) => each.slug).join(', ')}.`
        : `The plugin has no ${kind}s.`
    }`,
  )

/** Server component: loads a page as `loadPage` does and renders it. Throws for an unknown slug. */
export const GitPage = async ({
  children,
  render: Render,
  ...args
}: GitPageProps): Promise<ReactNode> => {
  const loaded = await loadPage(args)
  if (!loaded) {
    const { pages } = getRuntime(args.payload.config).options
    throw unknownSlug('GitPage', 'page', args.slug, pages)
  }
  return (
    <Render content={loaded.content} page={loaded.page}>
      {children}
    </Render>
  )
}

/** Server component: loads a global as `loadGlobal` does and renders it. Throws for an unknown slug. */
export const GitGlobal = async ({
  render: Render,
  ...args
}: GitGlobalProps): Promise<ReactNode> => {
  const loaded = await loadGlobal(args)
  if (!loaded) {
    const { globals } = getRuntime(args.payload.config).options
    throw unknownSlug('GitGlobal', 'global', args.slug, globals)
  }
  return <Render content={loaded.content} global={loaded.global} />
}
