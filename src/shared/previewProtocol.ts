import type { DocumentContent, DocumentKind } from '../types.js'
import { isObject } from './objects.js'
import { isOrder } from './order.js'
import { isTheme } from './theme.js'

export const PREVIEW_CONTENT = 'git-pages:content'
export const PREVIEW_READY = 'git-pages:ready'
export const PREVIEW_FOCUS = 'git-pages:focus'
export const PREVIEW_NAVIGATION_BLOCKED = 'git-pages:navigation-blocked'
export const PREVIEW_CONNECTED = 'git-pages:connected'

/** The page or global a content or connected message is for. */
export type PreviewTarget = { kind: DocumentKind; slug: string }

/** The sections of one page or global that the site has something to show with. */
export type SiteReport = {
  /** Whether the site shows the sections in the content's `order`. A missing value means no. */
  reorder?: boolean
  sectionIds: string[]
  /** Whether the site uses the page's SEO fields. A missing value means no. */
  seo?: boolean
  target: PreviewTarget
}

/**
 * The page or global a clicked section belongs to. The site marks a global's section with its
 * slug; a page's section has none of its own, so its slug is the one of the last page content
 * the editor sent, or null before any.
 */
export type FocusTarget = { kind: DocumentKind; slug: null | string }

/** Admin to preview iframe. */
export type ToPreview = {
  content: DocumentContent
  target: PreviewTarget
  type: typeof PREVIEW_CONTENT
}

/** Preview iframe to admin. */
export type FromPreview =
  | ({ type: typeof PREVIEW_CONNECTED } & SiteReport)
  | { href: string; type: typeof PREVIEW_NAVIGATION_BLOCKED }
  | { sectionId: string; target: FocusTarget; type: typeof PREVIEW_FOCUS }
  | { type: typeof PREVIEW_READY }

const isKind = (value: unknown): value is DocumentKind => value === 'page' || value === 'global'

const isPreviewTarget = (value: unknown): value is PreviewTarget =>
  isObject(value) && isKind(value.kind) && typeof value.slug === 'string'

const isPreviewContent = (kind: DocumentKind, content: unknown): boolean =>
  isObject(content) &&
  isObject(content.sections) &&
  (content.order === undefined || isOrder(content.order)) &&
  (kind === 'global' ||
    (isObject(content.seo) && (content.theme === undefined || isTheme(content.theme))))

export const isToPreview = (data: unknown): data is ToPreview =>
  isObject(data) &&
  data.type === PREVIEW_CONTENT &&
  isPreviewTarget(data.target) &&
  isPreviewContent(data.target.kind, data.content)

const isFocusTarget = (value: unknown): value is FocusTarget =>
  isObject(value) && isKind(value.kind) && (value.slug === null || typeof value.slug === 'string')

export const isFromPreview = (data: unknown): data is FromPreview =>
  isObject(data) &&
  (data.type === PREVIEW_READY ||
    (data.type === PREVIEW_CONNECTED &&
      isPreviewTarget(data.target) &&
      Array.isArray(data.sectionIds) &&
      data.sectionIds.every((id) => typeof id === 'string') &&
      (data.reorder === undefined || typeof data.reorder === 'boolean') &&
      (data.seo === undefined || typeof data.seo === 'boolean')) ||
    (data.type === PREVIEW_FOCUS &&
      typeof data.sectionId === 'string' &&
      isFocusTarget(data.target)) ||
    (data.type === PREVIEW_NAVIGATION_BLOCKED && typeof data.href === 'string'))
