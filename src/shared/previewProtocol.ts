import type { PageContent } from '../types.js'
import { isObject } from './objects.js'

export const PREVIEW_CONTENT = 'git-pages:content'
export const PREVIEW_READY = 'git-pages:ready'
export const PREVIEW_FOCUS = 'git-pages:focus'

/** Admin to preview iframe. */
export type ToPreview = { content: PageContent; type: typeof PREVIEW_CONTENT }

/** Preview iframe to admin. */
export type FromPreview =
  | { sectionId: string; type: typeof PREVIEW_FOCUS }
  | { type: typeof PREVIEW_READY }

export const isToPreview = (data: unknown): data is ToPreview =>
  isObject(data) &&
  data.type === PREVIEW_CONTENT &&
  isObject(data.content) &&
  isObject(data.content.sections) &&
  isObject(data.content.seo)

export const isFromPreview = (data: unknown): data is FromPreview =>
  isObject(data) &&
  (data.type === PREVIEW_READY ||
    (data.type === PREVIEW_FOCUS && typeof data.sectionId === 'string'))
