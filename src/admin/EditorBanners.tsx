'use client'

import { Banner, Button } from '@payloadcms/ui'
import React from 'react'

import type { PageState } from '../pages/queries.js'
import { DateText, useT, WhenText, withNodes } from './editorText.js'

/** The notices above the controls: a restored version, the draft, unreadable files, orphans. */
export function EditorBanners({
  busy,
  canEdit,
  canPublish,
  onCancelRestore,
  onDiscard,
  onUnschedule,
  restoredFrom,
  scheduleEnabled,
  state,
}: {
  busy: boolean
  canEdit: boolean
  canPublish: boolean
  onCancelRestore: () => void
  onDiscard: () => void
  onUnschedule: () => void
  restoredFrom: { date: string; id: string } | null
  scheduleEnabled: boolean
  state: PageState
}): React.JSX.Element {
  const t = useT()
  const { draft } = state
  const canDiscard = canEdit && (!draft?.publishAt || canPublish)
  return (
    <>
      {restoredFrom && (
        <Banner className="pb-banner">
          <span>
            {withNodes(t('showingVersion'), { date: <DateText date={restoredFrom.date} /> })}
          </span>
          <span className="pb-banner__actions">
            <Button
              buttonStyle="secondary"
              disabled={busy}
              margin={false}
              onClick={onCancelRestore}
              size="small"
            >
              {t('cancel')}
            </Button>
          </span>
        </Banner>
      )}

      {draft && (
        <Banner className="pb-banner">
          <span>
            {t('draftBanner', { by: draft.by || t('someone') })}
            {draft.publishAt && (
              <> {withNodes(t('scheduledFor'), { when: <WhenText date={draft.publishAt} /> })}</>
            )}
            {draft.blocked && (
              <strong>
                {' '}
                {t(draft.blocked.reason === 'invalid' ? 'blockedInvalid' : 'blockedChanged', {
                  summary: draft.blocked.summary ?? '',
                })}
              </strong>
            )}
            {draft.stale && draft.blocked?.reason !== 'changed' && <strong> {t('stale')}</strong>}
            {restoredFrom && <strong> {t('replacesDraft')}</strong>}
          </span>
          <span className="pb-banner__actions">
            {scheduleEnabled && draft.publishAt && (
              <Button
                buttonStyle="secondary"
                disabled={busy || !canPublish}
                margin={false}
                onClick={onUnschedule}
                size="small"
              >
                {t('unschedule')}
              </Button>
            )}
            <Button
              buttonStyle="secondary"
              disabled={busy || !canDiscard}
              margin={false}
              onClick={onDiscard}
              size="small"
            >
              {t('discardDraft')}
            </Button>
          </span>
        </Banner>
      )}

      {!draft && state.draftSha && (
        <Banner className="pb-banner">
          <span>{t('unreadableDraft')}</span>
          <span className="pb-banner__actions">
            <Button
              buttonStyle="secondary"
              disabled={busy || !canDiscard}
              margin={false}
              onClick={onDiscard}
              size="small"
            >
              {t('discardDraft')}
            </Button>
          </span>
        </Banner>
      )}

      {state.unreadable && (
        <Banner className="pb-banner">
          <span>{t(draft ? 'unreadableLiveWithDraft' : 'unreadableLive')}</span>
        </Banner>
      )}

      {state.orphaned.length > 0 && (
        <Banner className="pb-banner">
          <span>
            {withNodes(t('orphaned'), { paths: <code>{state.orphaned.join(', ')}</code> })}
          </span>
        </Banner>
      )}
    </>
  )
}
