'use client'

import { ConfirmationModal } from '@payloadcms/ui'
import React from 'react'

import { useT } from './editorText.js'

export const CANCEL_RESTORE_MODAL = 'git-pages-cancel-restore'
export const DISCARD_MODAL = 'git-pages-discard'
export const STALE_MODAL = 'git-pages-stale'

/**
 * The editor's confirmations: discarding the draft, publishing over outside changes, and leaving
 * a restored version that was edited since.
 */
export function EditorConfirmations({
  hasUnsavedChanges,
  onCancelStale,
  onConfirmCancelRestore,
  onConfirmDiscard,
  onConfirmStale,
  staleAction,
}: {
  /** The form has edits a discard would drop too. */
  hasUnsavedChanges: boolean
  onCancelStale: () => void
  onConfirmCancelRestore: () => void
  onConfirmDiscard: () => Promise<void>
  onConfirmStale: () => Promise<void>
  /** What the held request does, for the confirm button. */
  staleAction: 'publish' | 'schedule'
}): React.JSX.Element {
  const t = useT()
  return (
    <>
      <ConfirmationModal
        body={t('cancelRestoreBody')}
        cancelLabel={t('keepEditing')}
        confirmLabel={t('cancelRestore')}
        heading={t('cancelRestoreHeading')}
        modalSlug={CANCEL_RESTORE_MODAL}
        onConfirm={onConfirmCancelRestore}
      />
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
