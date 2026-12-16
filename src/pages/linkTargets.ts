import type { PayloadRequest } from 'payload'

import { isAllowed } from '../access.js'
import type { ResolvedOptions } from '../options.js'
import { isLinkUrl, type LinkTargetEntry } from '../shared/links.js'
import { isObject } from '../shared/objects.js'

const rejected = (req: PayloadRequest, what: string, url: unknown): void => {
  req.payload.logger.warn(
    `[@dsfiguer/payload-git-pages] ${what} returned an entry without a label or with a URL that is not allowed (${String(url)}).`,
  )
}

const pageTargets = async (
  options: ResolvedOptions,
  req: PayloadRequest,
  locale: null | string,
): Promise<LinkTargetEntry[]> => {
  const targets: LinkTargetEntry[] = []
  for (const page of options.pages) {
    if (!(await isAllowed(options, { action: 'read', page, req }))) {
      continue
    }
    const url: unknown = options.links.pageUrl({ locale, slug: page.slug })
    if (isLinkUrl(url)) {
      targets.push({ group: 'pages', label: page.label, url })
    } else {
      rejected(req, 'links.pageUrl', url)
    }
  }
  return targets
}

const extraTargets = async (
  options: ResolvedOptions,
  req: PayloadRequest,
  locale: null | string,
): Promise<LinkTargetEntry[]> => {
  if (!options.links.extra) {
    return []
  }
  let entries: unknown
  try {
    entries = await options.links.extra({ locale, req })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: '[@dsfiguer/payload-git-pages] links.extra threw.',
    })
    return []
  }
  if (!Array.isArray(entries)) {
    return []
  }
  const targets: LinkTargetEntry[] = []
  for (const entry of entries as unknown[]) {
    const label: unknown = isObject(entry) ? entry.label : undefined
    const url: unknown = isObject(entry) ? entry.url : undefined
    if (typeof label === 'string' && label.trim() !== '' && isLinkUrl(url)) {
      targets.push({ group: 'other', label, url })
    } else {
      rejected(req, 'links.extra', url)
    }
  }
  return targets
}

/**
 * What the link field's URL picker offers: each page this user may read at its `links.pageUrl`,
 * then the `links.extra` entries. Entries that fail the link rule are logged and left out.
 */
export const listLinkTargets = async (
  options: ResolvedOptions,
  req: PayloadRequest,
  locale: null | string,
): Promise<LinkTargetEntry[]> => [
  ...(await pageTargets(options, req, locale)),
  ...(await extraTargets(options, req, locale)),
]
