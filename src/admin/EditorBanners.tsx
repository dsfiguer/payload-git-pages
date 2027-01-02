'use client'

import { Banner, Button } from '@payloadcms/ui'
import React from 'react'

import type { PageState } from '../pages/queries.js'
import type { GitHubProblem } from '../storage/readable.js'
import type { GitPagesKey } from '../translations.js'
import { DateText, useT, WhenText, withNodes } from './editorText.js'
import { GitHubNotice } from './GitHubNotice.js'

/** The version loaded into the form; `date` is null when it is not among the newest commits. */
export type RestoredVersion = { date: null | string; id: string }

/**
 * The notices above the controls: GitHub cannot be used, why the page is read-only, a restored
 * version, the draft, unreadable files, orphans.
 */
export function EditorBanners({
  busy,
  canPublish,
  githubProblem,
  onCancelRestore,
  onDiscard,
  onUnschedule,
  readOnlyReason,
  restoredFrom,
  scheduleEnabled,
  state,
}: {
  busy: boolean
  canPublish: boolean
  /** Why GitHub cannot be used, so nothing can be saved; null when it can. */
  githubProblem: GitHubProblem | null
  onCancelRestore: () => void
  onDiscard: () => void
  onUnschedule: () => void
  /** Why the user cannot save; null when they can. */
  readOnlyReason: GitPagesKey | null
  restoredFrom: RestoredVersion | null
  scheduleEnabled: boolean
  state: PageState
}): React.JSX.Element {
  const t = useT()
  const { draft } = state
  // Discarding takes the same access as saving.
  const canDiscard = readOnlyReason === null && githubProblem === null
  return (
    <>
      {githubProblem && <GitHubNotice problem={githubProblem} />}

      {readOnlyReason && (
        <Banner className="pb-banner">
          <span>{t(readOnlyReason)}</span>
        </Banner>
      )}

      {restoredFrom && (
        <Banner className="pb-banner">
          <span>
            {restoredFrom.date === null
              ? t('showingVersionUndated')
              : withNodes(t('showingVersion'), { date: <DateText date={restoredFrom.date} /> })}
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
                disabled={busy || !canPublish || githubProblem !== null}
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
