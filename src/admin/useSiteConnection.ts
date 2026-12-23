'use client'

import { useCallback, useEffect, useReducer, useState } from 'react'

import type { SiteReport } from '../shared/previewProtocol.js'
import type { SiteDocument } from '../types.js'
import { useApiUrls } from './api.js'
import {
  initialConnection,
  isReportFor,
  LOAD_TIMEOUT_MS,
  nextConnection,
  probeSite,
  REPORT_TIMEOUT_MS,
  type SiteConnection,
} from './siteConnection.js'

export type SiteConnectionCheck = {
  /** Starts the check over; the frame reloads, as `frameKey` changes. */
  checkAgain: () => void
  connection: SiteConnection
  /** The preview frame's `key`. */
  frameKey: number
  onFrameLoad: () => void
  onReport: (report: SiteReport) => void
}

/** Follows whether the site in the preview frame says which sections of `page` it shows. */
export const useSiteConnection = ({
  locale,
  page,
  previewUrl,
}: {
  locale: null | string
  page: SiteDocument
  previewUrl: null | string
}): SiteConnectionCheck => {
  const urls = useApiUrls()
  const { kind, slug } = page
  const [connection, dispatch] = useReducer(nextConnection, previewUrl, initialConnection)
  const [attempt, setAttempt] = useState(0)
  const [loadedAttempt, setLoadedAttempt] = useState<null | number>(null)
  const checking = connection.status === 'checking'
  const loaded = loadedAttempt === attempt

  useEffect(() => {
    if (!checking || loaded) {
      return undefined
    }
    const timer = setTimeout(() => dispatch({ type: 'load-timeout' }), LOAD_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [checking, loaded])

  useEffect(() => {
    if (!checking || !loaded || !previewUrl) {
      return undefined
    }
    let cancelled = false
    const check = async (): Promise<void> => {
      const reachable = await probeSite({
        adminUrl: window.location.href,
        previewUrl,
        serverProbeUrl: urls.reachable({ kind, slug }, locale),
      })
      if (!cancelled) {
        dispatch({ reachable, type: 'probed' })
      }
    }
    const timer = setTimeout(() => void check(), REPORT_TIMEOUT_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [checking, kind, loaded, locale, previewUrl, slug, urls])

  const onReport = useCallback(
    (report: SiteReport): void => {
      if (isReportFor(report, { kind, slug })) {
        dispatch({
          reorder: report.reorder,
          sectionIds: report.sectionIds,
          seo: report.seo,
          type: 'reported',
        })
      }
    },
    [kind, slug],
  )
  const onFrameLoad = useCallback((): void => setLoadedAttempt(attempt), [attempt])
  const checkAgain = (): void => {
    setAttempt((current) => current + 1)
    dispatch({ type: 'restarted' })
  }

  return { checkAgain, connection, frameKey: attempt, onFrameLoad, onReport }
}
