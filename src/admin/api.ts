'use client'

import { toast, useConfig } from '@payloadcms/ui'
import { useMemo } from 'react'

import { asObject } from '../shared/objects.js'
import { type ApiUrls, createApiUrls } from '../shared/routes.js'
import type { GitPagesT } from '../translations.js'

/** The plugin's endpoint URLs for this admin's API route. */
export const useApiUrls = (): ApiUrls => {
  const { config } = useConfig()
  const apiRoute = config.routes.api
  return useMemo(() => createApiUrls(apiRoute), [apiRoute])
}

/** What an endpoint answers with when it fails: `{ code, message, errors }`. */
export type ApiFailure = {
  code: string
  /** Messages by content path, for fields and for the note and time inputs. */
  errors: Record<string, string>
  message: string
}

/** The `code` of a successful answer that is not JSON: a proxy or a sign-in page answered. */
const NOT_JSON = 'not-json'

export type ApiResult<Data> =
  | { data: Data; ok: true; status: number }
  | { failure: ApiFailure; ok: false; status: number }

const readFailure = async (response: Response): Promise<ApiFailure> => {
  const body = asObject(await response.json().catch(() => ({})))
  const errors = Object.fromEntries(
    Object.entries(asObject(body.errors)).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
  return {
    code: typeof body.code === 'string' ? body.code : '',
    errors,
    message: typeof body.message === 'string' ? body.message : '',
  }
}

/**
 * Sends `init` with the admin's cookie. Resolves with the parsed body of an answer, or with the
 * failure of an error answer; rejects only on network errors. The endpoints are this plugin's
 * own, so a successful body has the shape the caller names.
 */
export const request = async <Data>(url: string, init: RequestInit): Promise<ApiResult<Data>> => {
  const response = await fetch(url, { ...init, credentials: 'include' })
  if (!response.ok) {
    return { failure: await readFailure(response), ok: false, status: response.status }
  }
  const body = await response.text()
  try {
    const data: Data = JSON.parse(body)
    return { data, ok: true, status: response.status }
  } catch {
    const failure = { code: NOT_JSON, errors: {}, message: '' }
    return { failure, ok: false, status: response.status }
  }
}

export const getJson = <Data>(url: string, init: RequestInit = {}): Promise<ApiResult<Data>> =>
  request<Data>(url, init)

export const postJson = <Data>(
  url: string,
  body: unknown,
  init: RequestInit = {},
): Promise<ApiResult<Data>> =>
  request<Data>(url, {
    ...init,
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  })

/** The server's message, or why the action failed. */
export const toastFailure = (
  t: GitPagesT,
  action: string,
  { failure, status }: { failure: ApiFailure; status: number },
): void => {
  const reason = failure.code === NOT_JSON ? 'failedAnswer' : 'failed'
  toast.error(failure.message || t(reason, { action, status }))
}

export const toastOffline = (t: GitPagesT, action: string): void => {
  toast.error(t('failedOffline', { action }))
}
