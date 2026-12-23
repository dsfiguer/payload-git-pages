'use client'

import { useCallback } from 'react'

import { asObject } from '../shared/objects.js'
import type { DocumentContent } from '../types.js'
import { useApiUrls } from './api.js'

/**
 * Maps an image `src` under `publicPath` to the admin's own media route, which reads the file
 * from the storage: on GitHub the site serves a new image only once it has rebuilt. `absolute`
 * (in the browser only), so it also loads in a preview frame on another origin.
 */
export const useMediaUrl = (
  publicPath: string,
  { absolute = false }: { absolute?: boolean } = {},
): ((src: string) => string) => {
  const urls = useApiUrls()
  return useCallback(
    (src: string) => {
      const prefix = `${publicPath}/`
      if (!src.startsWith(prefix)) {
        return src
      }
      const url = urls.mediaFile(src.slice(prefix.length))
      return absolute && typeof window !== 'undefined'
        ? new URL(url, window.location.origin).href
        : url
    },
    [absolute, publicPath, urls],
  )
}

const isImageValue = (value: Record<string, unknown>): boolean =>
  typeof value.src === 'string' && typeof value.alt === 'string' && 'focalX' in value

const mapImageSources = (value: unknown, toUrl: (src: string) => string): unknown => {
  if (Array.isArray(value)) {
    return value.map((entry: unknown) => mapImageSources(entry, toUrl))
  }
  if (typeof value !== 'object' || value === null) {
    return value
  }
  const object = asObject(value)
  if (isImageValue(object) && typeof object.src === 'string') {
    return { ...object, src: toUrl(object.src) }
  }
  return Object.fromEntries(
    Object.entries(object).map(([key, entry]) => [key, mapImageSources(entry, toUrl)]),
  )
}

/** `content` with every image's `src` passed through `toUrl`, for the preview frame. */
export const withMediaUrls = (
  content: DocumentContent,
  toUrl: (src: string) => string,
): DocumentContent => {
  const sections = Object.fromEntries(
    Object.entries(content.sections).map(([id, data]) => [
      id,
      asObject(mapImageSources(data, toUrl)),
    ]),
  )
  if (!('seo' in content)) {
    return { order: content.order, sections }
  }
  return {
    order: content.order,
    sections,
    seo: {
      ...content.seo,
      image: content.seo.image && { ...content.seo.image, src: toUrl(content.seo.image.src) },
    },
    ...(content.theme ? { theme: content.theme } : {}),
  }
}
