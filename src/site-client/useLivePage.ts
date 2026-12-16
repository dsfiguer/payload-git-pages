'use client'

import { useEffect, useState } from 'react'

import type { PageContent } from '../types.js'
import { subscribePreview } from './previewConnection.js'

export type LivePageOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
}

/**
 * Outside the editor's preview frame returns `initial`; inside it, the editor's unsaved content.
 * `allowedOrigins` is read once, on mount.
 */
export const useLivePage = (initial: PageContent, options?: LivePageOptions): PageContent => {
  const [live, setLive] = useState<null | PageContent>(null)
  const [allowedOrigins] = useState(() => options?.allowedOrigins)

  useEffect(
    () =>
      subscribePreview((message) => {
        if (message.target.kind === 'page' && 'seo' in message.content) {
          setLive(message.content)
        }
      }, allowedOrigins),
    [allowedOrigins],
  )

  return live ?? initial
}
