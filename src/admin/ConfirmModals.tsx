'use client'

import { ConfirmationModal } from '@payloadcms/ui'
import React from 'react'

import { useT } from './editorText.js'

export const DISCARD_MODAL = 'git-pages-discard'
export const STALE_MODAL = 'git-pages-stale'

/** The editor's two confirmations: discarding the draft, and publishing over outside changes. */
export function EditorConfirmations({
  hasUnsavedChanges,
  onCancelStale,
  onConfirmDiscard,
  onConfirmStale,
  staleAction,
}: {
  /** The form has edits a discard would drop too. */
  hasUnsavedChanges: boolean
  onCancelStale: () => void
  onConfirmDiscard: () => Promise<void>
  onConfirmStale: () => Promise<void>
  /** What the held request does, for the confirm button. */
  staleAction: 'publish' | 'schedule'
}): React.JSX.Element {
  const t = useT()
  return (
    <>
      <ConfirmationModal
        body={t(hasUnsavedChanges ? 'discardConfirmUnsaved' : 'discardConfirm')}
        confirmLabel={t('actionDiscard')}
        heading={t('discardHeading')}
        modalSlug={DISCARD_MODAL}
        onConfirm={onConfirmDiscard}
      />
      <ConfirmationModal
        body={t('replaceStale')}
        confirmLabel={t(staleAction === 'schedule' ? 'actionSchedule' : 'actionPublish')}
        heading={t('replaceStaleHeading')}
        modalSlug={STALE_MODAL}
        onCancel={onCancelStale}
        onConfirm={onConfirmStale}
      />
    </>
  )
}
