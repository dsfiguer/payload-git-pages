import type { Payload } from 'payload'
import { createLocalReq } from 'payload'

import { accessArgs, canAccess } from '../access.js'
import { createPageDeps, documentsOf } from '../pages/deps.js'
import { readDraft } from '../pages/files.js'
import { getRuntime } from '../runtime.js'
import type { DocumentKind } from '../types.js'

export type LoadDraftArgs = {
  /** The request's headers (`await headers()` in Next.js): the Payload user is read from them. */
  headers: Headers
  /** Narrows the lookup; slugs are unique across pages and globals, so it is optional. */
  kind?: DocumentKind
  payload: Payload
  slug: string
}

/**
 * The raw JSON of the saved draft of a page or global, to pass to `getPage` or `getGlobal`; null
 * when there is no readable draft, no Payload user in `headers`, or the user fails the plugin's
 * admin gate or `read` access for the document. Read through the plugin's storage, so on a GitHub
 * site it comes from GitHub, or without a usable token from the drafts deployed with the site. The
 * site reads live files itself and calls this only for a draft view. Other storage errors (GitHub
 * rate limit, upstream) are thrown, not answered with null, since showing the live page silently
 * would mislead the editor. For dynamic rendering only: the answer depends on the visitor, so it must not be cached
 * or shared.
 */
export const loadDraft = async ({
  headers,
  kind,
  payload,
  slug,
}: LoadDraftArgs): Promise<unknown> => {
  const runtime = getRuntime(payload.config)
  const page = documentsOf(runtime.options).find(
    (candidate) => candidate.slug === slug && (kind === undefined || candidate.kind === kind),
  )
  if (!page) {
    const known = documentsOf(runtime.options).map((candidate) => candidate.slug)
    throw new Error(
      `[@dsfiguer/payload-git-pages] loadDraft: no page or global "${slug}". Use one of: ${known.join(', ')}.`,
    )
  }
  if (runtime.options.disabled) {
    return null
  }
  const { user } = await payload.auth({ headers })
  if (!user) {
    return null
  }
  const req = await createLocalReq({ req: { headers }, user }, payload)
  if (!(await canAccess(runtime.options, accessArgs('read', page, req)))) {
    return null
  }
  const stored = await readDraft(createPageDeps(runtime, payload, { reading: true }), page)
  return stored.file ? stored.file.content : null
}
