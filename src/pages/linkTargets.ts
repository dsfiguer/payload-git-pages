import type { PayloadRequest } from 'payload'

import { isAllowed } from '../access.js'
import type { ResolvedOptions } from '../options.js'
import { isLinkUrl, type LinkTargetEntry } from '../shared/links.js'
import { isObject } from '../shared/objects.js'

const PREFIX = '[@dsfiguer/payload-git-pages]'

const rejectedPageUrl = (req: PayloadRequest, slug: string, url: unknown): void => {
  req.payload.logger.warn(
    `${PREFIX} links.pageUrl returned a URL that is not allowed for page "${slug}" (${String(url)}).`,
  )
}

const rejectedExtra = (req: PayloadRequest, url: unknown): void => {
  req.payload.logger.warn(
    `${PREFIX} links.extra returned an entry without a label or with a URL that is not allowed (${String(url)}).`,
  )
}

const pageTargets = async (
  options: ResolvedOptions,
  req: PayloadRequest,
  locale: null | string,
): Promise<LinkTargetEntry[]> => {
  const targets: LinkTargetEntry[] = []
  for (const page of options.pages) {
    if (!(await isAllowed(options, { action: 'read', kind: 'page', page, req }))) {
      continue
    }
    let url: unknown
    try {
      url = options.links.pageUrl({ locale, slug: page.slug })
    } catch (error) {
      req.payload.logger.error({
        err: error,
        msg: `${PREFIX} links.pageUrl threw for page "${page.slug}".`,
      })
      continue
    }
    if (isLinkUrl(url)) {
      targets.push({ group: 'pages', label: page.label, url })
    } else {
      rejectedPageUrl(req, page.slug, url)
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
      msg: `${PREFIX} links.extra threw.`,
    })
    return []
  }
  if (!Array.isArray(entries)) {
    req.payload.logger.warn(
      `${PREFIX} links.extra returned ${entries === null ? 'null' : typeof entries} instead of an array.`,
    )
    return []
  }
  const targets: LinkTargetEntry[] = []
  for (const entry of entries as unknown[]) {
    const label: unknown = isObject(entry) ? entry.label : undefined
    const url: unknown = isObject(entry) ? entry.url : undefined
    if (typeof label === 'string' && label.trim() !== '' && isLinkUrl(url)) {
      targets.push({ group: 'other', label, url })
    } else {
      rejectedExtra(req, url)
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
