/** How long a check of the preview URL waits for an answer. */
export const PROBE_TIMEOUT_MS = 5000

/** The site is up but has no such page, so the page is not connected rather than out of reach. */
const NO_SUCH_PAGE: readonly number[] = [404, 410]

/**
 * Whether `response`, to a GET of `requested`, shows that the site answers: a status below 400 or
 * "no such page", and not redirected to another origin (such as a sign-in page).
 */
export const isSiteAnswer = (response: Pick<Response, 'status' | 'url'>, requested: URL): boolean =>
  (response.status < 400 || NO_SUCH_PAGE.includes(response.status)) &&
  new URL(response.url || requested.href).origin === requested.origin
