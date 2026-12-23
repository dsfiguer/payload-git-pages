'use client'

import { type RefObject, useCallback, useEffect } from 'react'

import {
  type FocusTarget,
  isFromPreview,
  PREVIEW_CONNECTED,
  PREVIEW_CONTENT,
  PREVIEW_FOCUS,
  PREVIEW_NAVIGATION_BLOCKED,
  PREVIEW_READY,
  type PreviewTarget,
  type SiteReport,
  type ToPreview,
} from '../shared/previewProtocol.js'
import type { DocumentContent } from '../types.js'

const SEND_DELAY_MS = 150

// `previewUrl` may be relative (such as `/`).
const originOf = (previewUrl: string): string => new URL(previewUrl, window.location.href).origin

const ignore = (): void => {}

type PreviewBridge = {
  /** Null while it is still loading: nothing is sent. */
  content: DocumentContent | null
  frame: RefObject<HTMLIFrameElement | null>
  /** A section was clicked in the preview. */
  onFocus?: (sectionId: string, target: FocusTarget) => void
  /** The preview did not follow a link or submit a form. */
  onNavigationBlocked?: () => void
  /** The site said which sections it shows, of this or of another page or global. */
  onReport?: (report: SiteReport) => void
  previewUrl: null | string
  /** The page or global `content` is of. */
  target: PreviewTarget
}

/**
 * Sends `content` to the preview iframe (debounced, and at once when the frame says it is ready)
 * and hands on what the frame says. Only messages from the preview URL's origin and that
 * iframe's window are accepted. The callbacks should be stable.
 */
export const usePreviewBridge = ({
  content,
  frame,
  onFocus = ignore,
  onNavigationBlocked = ignore,
  onReport = ignore,
  previewUrl,
  target: { kind, slug },
}: PreviewBridge): void => {
  const send = useCallback((): void => {
    if (previewUrl && content) {
      const message: ToPreview = { type: PREVIEW_CONTENT, content, target: { kind, slug } }
      frame.current?.contentWindow?.postMessage(message, originOf(previewUrl))
    }
  }, [content, frame, kind, previewUrl, slug])

  useEffect(() => {
    if (!previewUrl) {
      return undefined
    }
    const origin = originOf(previewUrl)
    const onMessage = (event: MessageEvent): void => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) {
        return
      }
      const message: unknown = event.data
      if (!isFromPreview(message)) {
        return
      }
      if (message.type === PREVIEW_READY) {
        send()
      } else if (message.type === PREVIEW_CONNECTED) {
        const { reorder, sectionIds, seo, target } = message
        onReport({ reorder, sectionIds, seo, target })
      } else if (message.type === PREVIEW_FOCUS) {
        onFocus(message.sectionId, message.target)
      } else if (message.type === PREVIEW_NAVIGATION_BLOCKED) {
        onNavigationBlocked()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [frame, onFocus, onNavigationBlocked, onReport, previewUrl, send])

  useEffect(() => {
    const timer = setTimeout(send, SEND_DELAY_MS)
    return () => clearTimeout(timer)
  }, [send])
}
