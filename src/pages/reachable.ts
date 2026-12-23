import { isSiteAnswer, PROBE_TIMEOUT_MS } from '../shared/reachability.js'

/** The URL when it is absolute http(s), else null: the server cannot resolve a relative one. */
const absoluteUrl = (previewUrl: null | string): null | URL => {
  try {
    const url = new URL(previewUrl ?? '')
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : null
  } catch {
    return null
  }
}

const MAX_REDIRECTS = 5

const isRedirect = (status: number): boolean => status >= 300 && status < 400

/**
 * Whether this server gets an answer from the preview URL. The request carries nothing of the
 * editor's: no cookies and no authorization. Redirects are followed by hand, so a request never
 * goes to another origin.
 */
export const isPreviewReachable = async (
  previewUrl: null | string,
  fetch: typeof globalThis.fetch,
): Promise<boolean> => {
  const requested = absoluteUrl(previewUrl)
  if (!requested) {
    return false
  }
  const signal = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  try {
    let url = requested
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      // oxlint-disable-next-line no-await-in-loop -- each address comes from the answer before it
      const response = await fetch(url.href, { method: 'GET', redirect: 'manual', signal })
      // Only the status and address matter.
      void response.body?.cancel().catch(() => {})
      const location = response.headers.get('location')
      if (!isRedirect(response.status) || !location) {
        return isSiteAnswer(response, requested)
      }
      url = new URL(location, url)
      if (url.origin !== requested.origin) {
        return false
      }
    }
    return false
  } catch {
    return false
  }
}
