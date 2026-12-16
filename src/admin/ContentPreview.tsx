'use client'

import React, { useMemo, useRef } from 'react'

import type { PageDefinition, PreviewBreakpoint, StoredContent } from '../types.js'
import { usePageContent } from './clientSections.js'
import { useMediaUrl, withMediaUrls } from './media.js'
import { usePreviewBridge } from './previewBridge.js'
import { PreviewPane } from './PreviewPane.js'
import type { SectionMeta } from './sectionMetas.js'

const ignoreFocus = (): void => {}

/** Read-only preview of stored content (a version) over the preview bridge. */
export function ContentPreview({
  breakpoints,
  content,
  mediaPublicPath,
  page,
  previewUrl,
  sections,
}: {
  breakpoints: PreviewBreakpoint[]
  content: StoredContent
  mediaPublicPath: string
  page: PageDefinition
  previewUrl: string
  sections: readonly SectionMeta[]
}): React.JSX.Element {
  const frame = useRef<HTMLIFrameElement>(null)
  const mediaUrl = useMediaUrl(mediaPublicPath, { absolute: true })
  const shown = usePageContent(page, sections, content)
  const withUrls = useMemo(() => withMediaUrls(shown, mediaUrl), [shown, mediaUrl])
  usePreviewBridge(frame, previewUrl, withUrls, ignoreFocus)
  return <PreviewPane breakpoints={breakpoints} frame={frame} url={previewUrl} />
}
