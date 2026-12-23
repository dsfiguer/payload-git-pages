/** What the editor knows about the site's side of the preview; the decisions, without React. */

import type { PreviewTarget, SiteReport } from '../shared/previewProtocol.js'
import { isSiteAnswer, PROBE_TIMEOUT_MS } from '../shared/reachability.js'
import { getJson } from './api.js'

/** How long the page has to load in the preview frame. */
export const LOAD_TIMEOUT_MS = 15_000

/** How long a loaded page has to report its sections. */
export const REPORT_TIMEOUT_MS = 5000

/** The server check has its own limit; this one also covers a server that does not answer. */
const SERVER_PROBE_TIMEOUT_MS = 2 * PROBE_TIMEOUT_MS

export type SiteConnection =
  | { cause: 'no-preview' | 'no-report'; status: 'not-connected' }
  | { reorder: boolean; sectionIds: readonly string[]; seo: boolean; status: 'connected' }
  | { status: 'checking' }
  | { status: 'unreachable' }

export type SiteConnectionEvent =
  | { reachable: boolean; type: 'probed' }
  | { reorder?: boolean; sectionIds: readonly string[]; seo?: boolean; type: 'reported' }
  | { type: 'load-timeout' }
  | { type: 'restarted' }

export const initialConnection = (previewUrl: null | string): SiteConnection =>
  previewUrl ? { status: 'checking' } : { cause: 'no-preview', status: 'not-connected' }

const sameIds = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((id) => second.includes(id))

/** A report connects from any state; a timeout or probe result only settles a running check. */
export const nextConnection = (
  current: SiteConnection,
  event: SiteConnectionEvent,
): SiteConnection => {
  if (event.type === 'reported') {
    const reorder = event.reorder === true
    const seo = event.seo === true
    return current.status === 'connected' &&
      current.reorder === reorder &&
      current.seo === seo &&
      sameIds(current.sectionIds, event.sectionIds)
      ? current
      : { reorder, sectionIds: event.sectionIds, seo, status: 'connected' }
  }
  if (event.type === 'restarted') {
    return { status: 'checking' }
  }
  if (current.status !== 'checking') {
    return current
  }
  return event.type === 'probed' && event.reachable
    ? { cause: 'no-report', status: 'not-connected' }
    : { status: 'unreachable' }
}

/** Whether a report is about the document being edited. */
export const isReportFor = ({ target }: SiteReport, document: PreviewTarget): boolean =>
  target.kind === document.kind && target.slug === document.slug

/** Whether the editor offers fields, and so saving and publishing. */
export const isEditable = ({ status }: SiteConnection): boolean =>
  status === 'connected' || status === 'unreachable'

/** Whether the SEO tab is offered. An unreachable site says nothing, so it is, as sections are. */
export const showsSeo = (connection: SiteConnection): boolean =>
  connection.status === 'unreachable' || (connection.status === 'connected' && connection.seo)

/** Whether sections can be moved: the site shows them in the content's order, or cannot be asked. */
export const canReorder = (connection: SiteConnection): boolean =>
  connection.status === 'unreachable' || (connection.status === 'connected' && connection.reorder)

/** The sections the site said nothing about. None before it has reported. */
export const unreportedSections = <Section extends { id: string }>(
  connection: SiteConnection,
  sections: readonly Section[],
): Section[] =>
  connection.status === 'connected'
    ? sections.filter(({ id }) => !connection.sectionIds.includes(id))
    : []

/**
 * Whether the preview URL answers. The browser asks a URL of the admin's own origin, with its
 * cookies; for another origin the server asks, at `serverProbeUrl`.
 */
export const probeSite = async ({
  adminUrl,
  previewUrl,
  serverProbeUrl,
}: {
  adminUrl: string
  previewUrl: string
  serverProbeUrl: string
}): Promise<boolean> => {
  try {
    const url = new URL(previewUrl, adminUrl)
    if (url.origin === new URL(adminUrl).origin) {
      const response = await fetch(url, {
        credentials: 'include',
        redirect: 'follow',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      })
      await response.body?.cancel().catch(() => {})
      return isSiteAnswer(response, url)
    }
    const result = await getJson<{ reachable: boolean }>(serverProbeUrl, {
      signal: AbortSignal.timeout(SERVER_PROBE_TIMEOUT_MS),
    })
    return result.ok && result.data.reachable
  } catch {
    return false
  }
}
