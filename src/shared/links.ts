const LINK_URL_PATTERN = /^(?:\/|#|https?:\/\/|mailto:|tel:)/

/** Whether `value` may be a link's URL: a path, `#anchor`, http(s), mailto: or tel: URL. */
export const isLinkUrl = (value: unknown): value is string =>
  typeof value === 'string' && LINK_URL_PATTERN.test(value)

const SAFE_SCHEMES = new Set(['http:', 'https:', 'mailto:', 'tel:'])

/**
 * Whether a browser would open `value` with a scheme other than http(s), mailto: or tel:, such as
 * `javascript:`. Parsed as a browser parses a link, which ignores tabs and leading spaces.
 */
export const hasUnsafeScheme = (value: unknown): boolean => {
  if (typeof value !== 'string') {
    return false
  }
  try {
    return !SAFE_SCHEMES.has(new URL(value, 'https://example.com').protocol)
  } catch {
    return false
  }
}

/** One entry of the link field's URL picker. */
export type LinkTargetEntry = {
  group: 'other' | 'pages'
  label: string
  url: string
}
