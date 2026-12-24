'use client'

import { useConfig, useTranslation } from '@payloadcms/ui'
import { formatDate } from '@payloadcms/ui/shared'
import React, { useMemo, useSyncExternalStore } from 'react'

import type { DraftState, PageStatus } from '../shared/status.js'
import { type GitPagesT, gitPagesT, STATUS_KEYS } from '../translations.js'

/** The plugin's strings in the admin's language. */
export const useT = (): GitPagesT => {
  const { t } = useTranslation()
  return useMemo(() => gitPagesT(t), [t])
}

/** A translated text with `{{name}}` placeholders filled by React nodes (dates, code). */
export const withNodes = (text: string, nodes: Record<string, React.ReactNode>): React.ReactNode =>
  text.split(/(\{\{\w+\}\})/).map((part, index) => (
    // The parts never reorder, so their position is a stable key.
    // oxlint-disable-next-line react/no-array-index-key
    <React.Fragment key={index}>{nodes[part.slice(2, -2)] ?? part}</React.Fragment>
  ))

/** A scheduled time in the viewer's local time, with the zone's name. */
export const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    timeZoneName: 'short',
    year: 'numeric',
  })

const subscribeNever = (): (() => void) => () => {}

/** False while rendering on the server and during hydration, so viewer-local text can wait. */
export const useHydrated = (): boolean =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  )

/** A date in the admin's date format and the viewer's timezone (so client-only, after hydration). */
export function DateText({ date }: { date: string }): React.JSX.Element {
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const hydrated = useHydrated()
  return (
    <time dateTime={date}>
      {hydrated ? formatDate({ date, i18n, pattern: config.admin.dateFormat }) : ''}
    </time>
  )
}

/** A scheduled time via `formatWhen`, client-only like DateText. */
export function WhenText({ date }: { date: string }): React.JSX.Element {
  const hydrated = useHydrated()
  return <time dateTime={date}>{hydrated ? formatWhen(date) : ''}</time>
}

/**
 * The page's status: Published, Draft, Scheduled · time, Needs review or Unreadable. "Not
 * committed" is an entry of its own beside it, so such a page is Published here.
 */
export function StatusText({
  draft,
  status,
}: {
  draft: DraftState | null
  status: PageStatus
}): React.ReactNode {
  const t = useT()
  return status === 'scheduled' && draft?.publishAt
    ? withNodes(t('scheduledStatus'), { when: <WhenText date={draft.publishAt} /> })
    : t(STATUS_KEYS[status === 'not-committed' ? 'published' : status])
}

/** Payload's live-preview toggle: an eye, struck through while the preview shows. */
export function EyeIcon({ off }: { off: boolean }): React.JSX.Element {
  return (
    <svg aria-hidden fill="none" height="20" stroke="currentColor" viewBox="0 0 24 24" width="20">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3" strokeWidth="1.5" />
      {off && <path d="M3 3l18 18" strokeWidth="1.5" />}
    </svg>
  )
}
