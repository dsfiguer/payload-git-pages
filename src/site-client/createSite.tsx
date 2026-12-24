'use client'

import type { ComponentType, ReactNode } from 'react'

import { asObject } from '../shared/objects.js'
import { orderSections } from '../shared/order.js'
import { sectionAttrs } from '../shared/sectionAttrs.js'
import type { SiteGlobalProps, SitePageProps } from '../shared/siteProps.js'
import type { PageContent } from '../types.js'
import { useConnectedSections } from './useConnectedSections.js'
import { useLiveGlobal } from './useLiveGlobal.js'
import { useLivePage } from './useLivePage.js'

/** What a section's component is rendered with. */
export type SectionComponentProps<Values = Record<string, unknown>> = {
  /** Spread on the root element, so clicking it in the preview opens the section's fields. */
  attributes: ReturnType<typeof sectionAttrs>
  id: string
  /** The section's values in one locale; name its generated interface as `Values`. */
  section: Values
}

/** What the `layout` of `createSite` is rendered with. */
export type SiteLayoutProps = {
  children: ReactNode
  /** The page as it is shown, with the editor's unsaved changes in the preview. */
  content: PageContent
}

type SlugsOf<Sections extends readonly { slug: string }[]> = Sections[number]['slug']

/** One function component per section slug. */
export type SectionComponents<Sections extends readonly { slug: string }[]> =
  string extends SlugsOf<Sections>
    ? 'Define each section with defineSection()'
    : { [Slug in SlugsOf<Sections>]: ComponentType<SectionComponentProps<never>> }

export type SiteOptions<Sections extends readonly { slug: string }[]> = {
  /** Admin origins allowed to drive the preview. Defaults to the site's own origin. */
  allowedOrigins?: string[]
  components: SectionComponents<Sections>
  /** Wraps a page's `children` and sections, for the theme. Globals are not wrapped. */
  layout?: ComponentType<SiteLayoutProps>
  /**
   * For sites that build their metadata from `content.seo` by hand instead of with
   * `seoMetadata()`, so the editor offers the SEO tab. Defaults to false.
   */
  seo?: boolean
}

export type Site = {
  Global: (props: SiteGlobalProps) => ReactNode
  Page: (props: SitePageProps) => ReactNode
}

type SectionComponent = ComponentType<SectionComponentProps>

// A function, or the object `memo`, `forwardRef` and `lazy` return.
const isComponent = (value: unknown): value is SectionComponent =>
  typeof value === 'function' || (typeof value === 'object' && value !== null)

/**
 * The renderer of a site's pages and globals. Call it in a `'use client'` file of the site, with
 * the sections imported as a type only (`createSite<typeof sections>`), and export `Page` and
 * `Global` as separate constants. Both show the editor's unsaved content inside its preview.
 */
export const createSite = <Sections extends readonly { slug: string }[]>({
  allowedOrigins,
  components,
  layout: Layout,
  seo,
}: SiteOptions<Sections>): Site => {
  const bySlug = asObject(components)

  /** The document's sections that have a component, in order. */
  const shownSections = (
    sections: readonly { id: string; type: string }[],
  ): { Component: SectionComponent; id: string }[] =>
    sections.flatMap(({ id, type }) => {
      const Component = Object.hasOwn(bySlug, type) ? bySlug[type] : undefined
      return isComponent(Component) ? [{ Component, id }] : []
    })

  const renderSections = (
    sections: readonly { id: string; type: string }[],
    values: Record<string, Record<string, unknown>>,
    global?: string,
  ): ReactNode =>
    shownSections(sections).map(({ Component, id }) => {
      const section = values[id]
      return section ? (
        <Component attributes={sectionAttrs(id, { global })} id={id} key={id} section={section} />
      ) : null
    })

  const shownIds = (sections: readonly { id: string; type: string }[]): string[] =>
    shownSections(sections).map(({ id }) => id)

  const Page = ({ children, content, page }: SitePageProps): ReactNode => {
    const live = useLivePage(content, { allowedOrigins, slug: page.slug })
    useConnectedSections(
      {
        kind: 'page',
        reorder: true,
        sectionIds: shownIds(page.sections),
        seo,
        slug: page.slug,
      },
      { allowedOrigins },
    )
    const body = (
      <>
        {children}
        {renderSections(orderSections(page.sections, live.order), live.sections)}
      </>
    )
    return Layout ? <Layout content={live}>{body}</Layout> : body
  }

  const Global = ({ content, global }: SiteGlobalProps): ReactNode => {
    const live = useLiveGlobal(global.slug, content, { allowedOrigins })
    useConnectedSections(
      {
        kind: 'global',
        reorder: true,
        sectionIds: shownIds(global.sections),
        slug: global.slug,
      },
      { allowedOrigins },
    )
    const sections = orderSections(global.sections, live.order)
    return <>{renderSections(sections, live.sections, global.slug)}</>
  }

  return { Global, Page }
}
