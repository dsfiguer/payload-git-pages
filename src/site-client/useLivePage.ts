'use client'

import { useEffect, useState } from 'react'

import {
  type FromPreview,
  isToPreview,
  PREVIEW_FOCUS,
  PREVIEW_NAVIGATION_BLOCKED,
  PREVIEW_READY,
} from '../shared/previewProtocol.js'
import type { PageContent } from '../types.js'

export type LivePageOptions = {
  /** Admin origins allowed to drive the preview. Defaults to this page's own origin. */
  allowedOrigins?: string[]
}

/** The absolute URL of `target` as seen from this page, or null when it cannot be parsed. */
const resolveUrl = (target: null | string): null | URL => {
  try {
    return new URL(target ?? '', document.baseURI)
  } catch {
    return null
  }
}

/** Whether going to `url` leaves this page: another origin, path or query; a `#hash` alone does not. */
const leavesPage = (url: null | URL): boolean => {
  if (!url) {
    return true
  }
  const here = window.location
  return url.origin !== here.origin || url.pathname !== here.pathname || url.search !== here.search
}

/**
 * Wires this window to the editor that framed it: shows the editor's unsaved content and turns
 * clicks on `[data-section]` elements into "open this section" requests. Once the editor has
 * answered, link clicks and form submissions that would leave this page are stopped and
 * reported, so the preview stays on the page. Returns a cleanup, or undefined when it stayed
 * inert (not framed, no referrer, or an origin that is not allowed).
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

  let editorAnswered = false
  const onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (event.origin === editorOrigin && event.source === window.parent && isToPreview(data)) {
      editorAnswered = true
      onContent(data.content)
    }
  }
  const blockNavigation = (event: Event, url: null | URL, href: null | string): void => {
    if (editorAnswered && leavesPage(url)) {
      event.preventDefault()
      post({ href: url?.href ?? href ?? '', type: PREVIEW_NAVIGATION_BLOCKED })
    }
  }
  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null
    const href = target?.closest('a[href]')?.getAttribute('href') ?? null
    if (href !== null) {
      blockNavigation(event, resolveUrl(href), href)
    }
    const sectionId = target?.closest('[data-section]')?.getAttribute('data-section')
    if (sectionId) {
      event.preventDefault()
      post({ sectionId, type: PREVIEW_FOCUS })
    }
  }
  const onSubmit = (event: SubmitEvent): void => {
    const form = event.target instanceof HTMLFormElement ? event.target : null
    const action = event.submitter?.getAttribute('formaction') ?? form?.getAttribute('action') ?? ''
    if (editorAnswered) {
      event.preventDefault()
      post({ href: resolveUrl(action)?.href ?? action, type: PREVIEW_NAVIGATION_BLOCKED })
    }
  }
  window.addEventListener('message', onMessage)
  // Capture phase, so links inside a section do not navigate first.
  document.addEventListener('click', onClick, true)
  document.addEventListener('submit', onSubmit, true)
  post({ type: PREVIEW_READY })
  return () => {
    window.removeEventListener('message', onMessage)
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('submit', onSubmit, true)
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
