'use client'

import { useEffect, useState } from 'react'

import type { PageContent } from '../types.js'
import { subscribePreview } from './previewConnection.js'

export type LivePageOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
  /**
   * The slug of the page `initial` is of. With it, content the editor sends for another page, as
   * after a redirect in the preview, is not shown.
   */
  slug?: string
}

/**
 * Outside the editor's preview frame returns `initial`; inside it, the editor's unsaved content.
 * `allowedOrigins` is read once, on mount.
 */
export const useLivePage = (initial: PageContent, options?: LivePageOptions): PageContent => {
  const slug = options?.slug
  // Kept with its slug, so content of another page is never shown after `slug` changes.
  const [live, setLive] = useState<{ content: PageContent; slug: string } | null>(null)
  const [allowedOrigins] = useState(() => options?.allowedOrigins)

  useEffect(
    () =>
      subscribePreview((message) => {
        if (message.target.kind === 'page' && 'seo' in message.content) {
          setLive({ content: message.content, slug: message.target.slug })
        }
      }, allowedOrigins),
    [allowedOrigins],
  )

  return live && (slug === undefined || live.slug === slug) ? live.content : initial
}
