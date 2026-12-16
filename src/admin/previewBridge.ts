'use client'

import { type RefObject, useCallback, useEffect } from 'react'

import {
  isFromPreview,
  PREVIEW_CONTENT,
  PREVIEW_FOCUS,
  PREVIEW_READY,
  type ToPreview,
} from '../shared/previewProtocol.js'
import type { PageContent } from '../types.js'

const SEND_DELAY_MS = 150

// `previewUrl` may be relative (such as `/`).
const originOf = (previewUrl: string): string => new URL(previewUrl, window.location.href).origin

/**
 * Sends `content` to the preview iframe (debounced, and at once when the frame says it is ready)
 * and calls `onFocus` for sections clicked in it. Only messages from the preview URL's origin
 * and that iframe's window are accepted. `onFocus` should be stable.
 */
export const usePreviewBridge = (
  frame: RefObject<HTMLIFrameElement | null>,
  previewUrl: null | string,
  content: PageContent,
  onFocus: (sectionId: string) => void,
): void => {
  const send = useCallback((): void => {
    if (previewUrl) {
      const message: ToPreview = { type: PREVIEW_CONTENT, content }
      frame.current?.contentWindow?.postMessage(message, originOf(previewUrl))
    }
  }, [content, frame, previewUrl])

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
      } else if (message.type === PREVIEW_FOCUS) {
        onFocus(message.sectionId)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [frame, onFocus, previewUrl, send])

  useEffect(() => {
    const timer = setTimeout(send, SEND_DELAY_MS)
    return () => clearTimeout(timer)
  }, [send])
}
