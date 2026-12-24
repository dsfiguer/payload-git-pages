'use client'

import { useForm } from '@payloadcms/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js'
import type { FormState } from 'payload'
import { useCallback, useEffect, useRef, useTransition } from 'react'

import { replaceFormState } from './payloadAdapter.js'

export type Refresh = (options?: { reload?: boolean; version?: null | string }) => void

/**
 * Re-reads the page from the server after an action. Until a refresh lands the page state (its
 * shas) is stale, so actions wait for it (`refreshing`). `reload`: load the server's page into
 * the form once it lands, then call `onReloaded` so state kept beside the form can reset.
 * `version`: go to the page with that version loaded, or null for the page as saved. The browser's
 * Back and Forward buttons move between these too, and then the form is loaded the same way.
 */
export const useRefresh = (
  initialState: FormState,
  restoredId: null | string,
  onReloaded: () => void,
): { onLeave: () => void; refresh: Refresh; refreshing: boolean } => {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { dispatchFields, setModified, setProcessing } = useForm()
  const [refreshing, startRefresh] = useTransition()
  const reloadNext = useRef(false)
  const expectedVersion = useRef(restoredId)
  const leaving = useRef(false)
  const onLeave = useCallback((): void => {
    leaving.current = true
  }, [])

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
    ({ reload = false, version } = {}) => {
      if (reload) {
        reloadNext.current = true
        // Fields are read-only until the reload lands, so nothing typed meanwhile is lost.
        setProcessing(true)
      }
      if (version === undefined || leaving.current) {
        // An action that ends after the viewer chose to leave must not bring them back.
        startRefresh(() => router.refresh())
        return
      }
      expectedVersion.current = version
      startRefresh(() => router.push(urlWith(version)))
    },
    [router, setProcessing, urlWith],
  )

  // Every refresh brings a new `initialState`. The form loads it only when the action asked for
  // a reload (restore, discard), so a save's refresh cannot drop typing or field errors, or when
  // the version shown changed without one.
  useEffect(() => {
    leaving.current = false
    const movedInHistory = expectedVersion.current !== restoredId
    if (reloadNext.current || movedInHistory) {
      reloadNext.current = false
      expectedVersion.current = restoredId
      replaceFormState(dispatchFields, initialState)
      setModified(false)
      setProcessing(false)
      onReloaded()
      if (movedInHistory) {
        // The browser's history holds the page as it was when it was left.
        refresh({ reload: true })
      }
    }
  }, [dispatchFields, initialState, onReloaded, refresh, restoredId, setModified, setProcessing])

  return { onLeave, refresh, refreshing }
}
