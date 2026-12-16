'use client'

import React, { useMemo, useRef } from 'react'

import type { PreviewBreakpoint, SiteDocument, StoredContent, Theme } from '../types.js'
import { usePageContent } from './clientSections.js'
import { useMediaUrl, withMediaUrls } from './media.js'
import { usePreviewBridge } from './previewBridge.js'
import { PreviewPane } from './PreviewPane.js'
import type { SectionMeta } from './sectionMetas.js'

const ignore = (): void => {}

/** Read-only preview of stored content (a version) over the preview bridge. */
export function ContentPreview({
  breakpoints,
  content,
  draftUrl,
  mediaPublicPath,
  page,
  previewUrl,
  sections,
  themeDefault,
}: {
  breakpoints: PreviewBreakpoint[]
  content: StoredContent
  draftUrl: null | string
  mediaPublicPath: string
  page: SiteDocument
  previewUrl: string
  sections: readonly SectionMeta[]
  /** Set on a page with a light/dark setting: the version then shows its theme or this default. */
  themeDefault: Theme | undefined
}): React.JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null)
  const mediaUrl = useMediaUrl(mediaPublicPath, { absolute: true })
  const shown = usePageContent(page, sections, content, themeDefault)
  const withUrls = useMemo(() => withMediaUrls(shown, mediaUrl), [shown, mediaUrl])
  usePreviewBridge(frame, previewUrl, page, withUrls, ignore, ignore)
  return (
    <PreviewPane breakpoints={breakpoints} draftUrl={draftUrl} frame={frame} url={previewUrl} />
  )
}
