'use client'

import { useEffect, useState } from 'react'

import type { GlobalContent } from '../types.js'
import { subscribePreview } from './previewConnection.js'

export type LiveGlobalOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
}

/**
 * Outside the editor's preview frame returns `initial`; inside it, the unsaved content of the
 * global `slug` while the editor has that global open. `allowedOrigins` is read once, on mount.
 */
export const useLiveGlobal = (
  slug: string,
  initial: GlobalContent,
  options?: LiveGlobalOptions,
): GlobalContent => {
  // Kept with its slug, so content of another global is never shown after `slug` changes.
  const [live, setLive] = useState<{ content: GlobalContent; slug: string } | null>(null)
  const [allowedOrigins] = useState(() => options?.allowedOrigins)

  useEffect(
    () =>
      subscribePreview((message) => {
        if (message.target.kind === 'global' && message.target.slug === slug) {
          setLive({ content: message.content, slug })
        }
      }, allowedOrigins),
    [allowedOrigins, slug],
  )

  return live?.slug === slug ? live.content : initial
}
