'use client'

import { useEffect, useState } from 'react'

import { isLinkUrl, type LinkTargetEntry } from '../shared/links.js'
import { asObject } from '../shared/objects.js'
import { getJson, useApiUrls } from './api.js'

/** How long a locale's targets are reused; new pages and posts show up after a minute. */
const REUSE_MS = 60_000

const loaded = new Map<string, { at: number; targets: Promise<LinkTargetEntry[]> }>()

const isTargetEntry = (value: unknown): value is LinkTargetEntry => {
  const entry = asObject(value)
  return (
    typeof entry.label === 'string' &&
    isLinkUrl(entry.url) &&
    (entry.group === 'pages' || entry.group === 'other')
  )
}

/**
 * The targets at `url`, one request per URL however many link fields ask. A failure gives no
 * targets and is not remembered; the field still takes any URL typed in.
 */
const loadTargets = (url: string): Promise<LinkTargetEntry[]> => {
  const cached = loaded.get(url)
  if (cached && Date.now() - cached.at < REUSE_MS) {
    return cached.targets
  }
  const targets = getJson<{ targets?: unknown }>(url)
    .then((result) => {
      if (!result.ok || !Array.isArray(result.data.targets)) {
        loaded.delete(url)
        return []
      }
      return result.data.targets.filter(isTargetEntry)
    })
    .catch(() => {
      loaded.delete(url)
      return []
    })
  loaded.set(url, { at: Date.now(), targets })
  return targets
}

/** The pages and other entries a link can point to in `locale` (null without localization). */
export const useLinkTargets = (locale: null | string | undefined): LinkTargetEntry[] => {
  const url = useApiUrls().linkTargets(locale)
  const [targets, setTargets] = useState<LinkTargetEntry[]>([])
  useEffect(() => {
    let current = true
    void loadTargets(url).then((entries) => {
      if (current) {
        setTargets(entries)
      }
    })
    return () => {
      current = false
    }
  }, [url])
  return targets
}
