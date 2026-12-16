'use client'

import { useForm } from '@payloadcms/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js'
import type { FormState } from 'payload'
import { useCallback, useEffect, useRef, useTransition } from 'react'

import { replaceFormState } from './payloadAdapter.js'

export type Refresh = (options?: { reload?: boolean; url?: string }) => void

/**
 * Re-reads the page from the server after an action. Until a refresh lands the page state (its
 * shas) is stale, so actions wait for it (`refreshing`). `reload`: load the server's page into
 * the form once it lands, then call `onReloaded` so state kept beside the form can reset. `url`:
 * go there instead.
 */
export const useRefresh = (
  initialState: FormState,
  onReloaded: () => void,
): { refresh: Refresh; refreshing: boolean; urlWith: (version: null | string) => string } => {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { dispatchFields, setModified, setProcessing } = useForm()
  const [refreshing, startRefresh] = useTransition()
  const reloadNext = useRef(false)

  /** This page's URL with `?version=` set (a restored version) or removed. */
  const urlWith = useCallback(
    (version: null | string): string => {
      const params = new URLSearchParams(searchParams?.toString())
      if (version) {
        params.set('version', version)
      } else {
        params.delete('version')
      }
      const query = params.toString()
      return query ? `${pathname}?${query}` : pathname
    },
    [pathname, searchParams],
  )

  const refresh = useCallback<Refresh>(
    ({ reload = false, url } = {}) => {
      if (reload) {
        reloadNext.current = true
        // Fields are read-only until the reload lands, so nothing typed meanwhile is lost.
        setProcessing(true)
      }
      startRefresh(() => (url ? router.push(url) : router.refresh()))
    },
    [router, setProcessing],
  )

  // Every refresh brings a new `initialState`. The form loads it only when the action asked for
  // a reload (restore, discard), so a save's refresh cannot drop typing or field errors.
  useEffect(() => {
    if (reloadNext.current) {
      reloadNext.current = false
      replaceFormState(dispatchFields, initialState)
      setModified(false)
      setProcessing(false)
      onReloaded()
    }
  }, [dispatchFields, initialState, onReloaded, setModified, setProcessing])

  return { refresh, refreshing, urlWith }
}
