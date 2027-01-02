import type { GitPagesKey } from './translations.js'
import { formatMessage, gitPagesEn } from './translations.js'

export type ErrorCode =
  | 'bad-image'
  | 'bad-request'
  | 'bad-secret'
  | 'branch-busy'
  | 'branch-protected'
  | 'disabled'
  | 'forbidden'
  | 'github-auth'
  | 'github-not-found'
  | 'github-token-missing'
  | 'invalid'
  | 'lfs-tracked'
  | 'not-found'
  | 'past-time'
  | 'rate-limited'
  | 'read-only'
  | 'scheduling-off'
  | 'stale'
  | 'too-large'
  | 'too-many-pixels'
  | 'unauthorized'
  | 'upstream'
  | 'write-denied'

export type ErrorParams = Record<string, number | string>

/** A translatable message: keys of `gitPagesEn` without plural forms. */
export type MessageKey = Exclude<keyof typeof gitPagesEn, `${string}_${'one' | 'other'}`>

/** `message` is English; `i18n`, when set, is what the endpoint translates it from. */
export type ErrorFieldDetail = {
  i18n?: { key: MessageKey; params?: ErrorParams }
  message: string
  path: string
}

type ErrorKey = Extract<keyof typeof gitPagesEn, 'disabled' | `error${string}`>

const errorTable: Record<ErrorCode, { i18nKey: ErrorKey; status: number }> = {
  'bad-image': { i18nKey: 'errorBadImage', status: 400 },
  'bad-request': { i18nKey: 'errorBadRequest', status: 400 },
  'bad-secret': { i18nKey: 'errorBadSecret', status: 401 },
  'branch-busy': { i18nKey: 'errorBranchBusy', status: 409 },
  'branch-protected': { i18nKey: 'errorBranchProtected', status: 502 },
  disabled: { i18nKey: 'disabled', status: 404 },
  forbidden: { i18nKey: 'errorForbidden', status: 403 },
  'github-auth': { i18nKey: 'errorGithubAuth', status: 502 },
  'github-not-found': { i18nKey: 'errorGithubNotFound', status: 502 },
  'github-token-missing': { i18nKey: 'errorGithubTokenMissing', status: 503 },
  invalid: { i18nKey: 'errorInvalid', status: 400 },
  'lfs-tracked': { i18nKey: 'errorLfsTracked', status: 503 },
  'not-found': { i18nKey: 'errorNotFound', status: 404 },
  'past-time': { i18nKey: 'errorPastTime', status: 400 },
  'rate-limited': { i18nKey: 'errorRateLimited', status: 429 },
  'read-only': { i18nKey: 'errorReadOnly', status: 503 },
  'scheduling-off': { i18nKey: 'errorSchedulingOff', status: 404 },
  stale: { i18nKey: 'errorStale', status: 409 },
  'too-large': { i18nKey: 'errorTooLarge', status: 413 },
  'too-many-pixels': { i18nKey: 'errorTooManyPixels', status: 413 },
  unauthorized: { i18nKey: 'errorUnauthorized', status: 401 },
  upstream: { i18nKey: 'errorUpstream', status: 502 },
  'write-denied': { i18nKey: 'errorWriteDenied', status: 503 },
}

export type GitPagesErrorExtra = {
  cause?: unknown
  /** `invalid`: the errors by content path, shown on the fields. */
  fieldErrors?: ErrorFieldDetail[]
  /** `rate-limited`: seconds until GitHub accepts requests again, sent as `Retry-After`. */
  retryAfterSeconds?: number
}

/**
 * Every error the plugin raises at runtime. `message` is the English text; the endpoints
 * translate it from `i18nKey` and `params` with the request's language.
 */
export class GitPagesError extends Error {
  readonly code: ErrorCode
  readonly fieldErrors: ErrorFieldDetail[]
  readonly i18nKey: ErrorKey
  readonly params: ErrorParams
  readonly retryAfterSeconds: number | undefined
  readonly status: number

  constructor(code: ErrorCode, params: ErrorParams = {}, extra: GitPagesErrorExtra = {}) {
    const { i18nKey, status } = errorTable[code]
    super(formatMessage(gitPagesEn[i18nKey], params), { cause: extra.cause })
    this.name = 'GitPagesError'
    this.code = code
    this.fieldErrors = extra.fieldErrors ?? []
    this.i18nKey = i18nKey
    this.params = params
    this.retryAfterSeconds = extra.retryAfterSeconds
    this.status = status
  }
}

/**
 * By name, not `instanceof`: a Next.js build bundles this module once for the API routes and once
 * for the admin views, and the storage made in one throws errors that the other must recognise.
 */
export const isGitPagesError = (error: unknown): error is GitPagesError =>
  error instanceof Error && error.name === 'GitPagesError'

/**
 * The JSON response for `error`: `{ code, message, errors }`, `errors` being the field messages by
 * content path. `translate` is the request's `t` for the plugin namespace;
 * without it the English message is used.
 */
export const errorResponse = (
  error: GitPagesError,
  translate?: (key: GitPagesKey, params?: ErrorParams) => string,
): Response => {
  const fieldMessage = ({ i18n, message }: ErrorFieldDetail): string =>
    translate && i18n ? translate(i18n.key, i18n.params) : message
  // A summary that repeats a translatable field message is translated with it.
  const summaryDetail = error.fieldErrors.find(
    (detail) => detail.i18n && detail.message === error.params.summary,
  )
  const params = summaryDetail
    ? { ...error.params, summary: fieldMessage(summaryDetail) }
    : error.params
  return Response.json(
    {
      code: error.code,
      errors: Object.fromEntries(
        error.fieldErrors.map((detail) => [detail.path, fieldMessage(detail)]),
      ),
      message: translate ? translate(error.i18nKey, params) : error.message,
    },
    {
      headers:
        error.retryAfterSeconds === undefined
          ? undefined
          : { 'Retry-After': String(error.retryAfterSeconds) },
      status: error.status,
    },
  )
}
