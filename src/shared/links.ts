const LINK_URL_PATTERN = /^(?:\/|#|https?:\/\/|mailto:|tel:)/

/** Whether `value` may be a link's URL: a path, `#anchor`, http(s), mailto: or tel: URL. */
export const isLinkUrl = (value: unknown): value is string =>
  typeof value === 'string' && LINK_URL_PATTERN.test(value)

/** One entry of the link field's URL picker. */
export type LinkTargetEntry = {
  group: 'other' | 'pages'
  label: string
  url: string
}
