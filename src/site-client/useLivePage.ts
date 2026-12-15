'use client'

import { useEffect, useState } from 'react'

import {
  type FromPreview,
  isToPreview,
  PREVIEW_FOCUS,
  PREVIEW_READY,
} from '../shared/previewProtocol.js'
import type { PageContent } from '../types.js'

export type LivePageOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
}

/**
 * Wires this window to the editor that framed it: shows the editor's unsaved content and turns
 * clicks on `[data-section]` elements into "open this section" requests. Returns a cleanup, or
 * undefined when it stayed inert (not framed, no referrer, or an origin that is not allowed).
 */
export const connectPreview = (
  onContent: (content: PageContent) => void,
  allowedOrigins: readonly string[] = [window.location.origin],
): (() => void) | undefined => {
  if (window.parent === window) {
    return undefined
  }
  // Trust only the page that framed us; without a referrer we cannot tell who that is.
  let editorOrigin: string
  try {
    editorOrigin = new URL(document.referrer).origin
  } catch {
    return undefined
  }
  if (!allowedOrigins.includes(editorOrigin)) {
    return undefined
  }
  const post = (message: FromPreview): void => window.parent.postMessage(message, editorOrigin)

  const onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (event.origin === editorOrigin && event.source === window.parent && isToPreview(data)) {
      onContent(data.content)
    }
  }
  const onClick = (event: MouseEvent): void => {
    const element = event.target instanceof Element ? event.target.closest('[data-section]') : null
    const sectionId = element?.getAttribute('data-section')
    if (sectionId) {
      event.preventDefault()
      post({ sectionId, type: PREVIEW_FOCUS })
    }
  }
  window.addEventListener('message', onMessage)
  // Capture phase, so links inside a section do not navigate first.
  document.addEventListener('click', onClick, true)
  post({ type: PREVIEW_READY })
  return () => {
    window.removeEventListener('message', onMessage)
    document.removeEventListener('click', onClick, true)
  }
}

/**
 * Outside the editor's preview frame returns `initial`; inside it, the editor's unsaved content.
 * `allowedOrigins` is read once, on mount.
 */
export const useLivePage = (initial: PageContent, options?: LivePageOptions): PageContent => {
  const [live, setLive] = useState<null | PageContent>(null)
  const [allowedOrigins] = useState(() => options?.allowedOrigins)

  useEffect(() => connectPreview(setLive, allowedOrigins), [allowedOrigins])

  return live ?? initial
}
