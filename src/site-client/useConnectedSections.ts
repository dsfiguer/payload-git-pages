'use client'

import { useEffect, useState } from 'react'

import type { DocumentKind } from '../types.js'
import { reportSections, subscribePreview } from './previewConnection.js'

/** The sections of one page or global that the site shows. */
export type ConnectedSections = {
  kind: DocumentKind
  /** Set it when the sections are rendered in `content.order`, so the editor lets them be moved. */
  reorder?: boolean
  /** Every section the site has something to show with, also one that is empty now. */
  sectionIds: readonly string[]
  /**
   * For a page whose metadata is built from `content.seo` by hand, so the editor offers the SEO
   * tab. `seoMetadata()` says so itself.
   */
  seo?: boolean
  slug: string
}

export type ConnectedSectionsOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
}

/**
 * For sites that render without `createSite`: inside the editor's preview frame, tells the editor
 * which sections this page shows, so it offers them for editing. `allowedOrigins` is read once,
 * on mount.
 */
export const useConnectedSections = (
  { kind, reorder, sectionIds, seo, slug }: ConnectedSections,
  options?: ConnectedSectionsOptions,
): void => {
  const [allowedOrigins] = useState(() => options?.allowedOrigins)
  // Compared by value: a new array with the same ids is the same report.
  const ids = JSON.stringify(sectionIds)

  // Declared before the subscription, so a report is on record when the connection is made.
  useEffect(() => {
    const reported: string[] = JSON.parse(ids)
    return reportSections({ reorder, sectionIds: reported, seo, target: { kind, slug } })
  }, [ids, kind, reorder, seo, slug])

  useEffect(() => subscribePreview(() => {}, allowedOrigins), [allowedOrigins])
}
