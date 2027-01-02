'use client'

import { Button, ExternalLinkIcon } from '@payloadcms/ui'
import React from 'react'

import type { PageState } from '../pages/queries.js'
import { DateText, EyeIcon, StatusText, useT } from './editorText.js'

/** The bar under the banners: status and dates, then preview toggles, Save draft and Publish…. */
export function EditorControls({
  canSaveDraft,
  canStartPublish,
  githubOff,
  onPublish,
  onSaveDraft,
  onTogglePreview,
  previewUrl,
  publishButton,
  showPreview,
  showPreviewToggle,
  state,
}: {
  canSaveDraft: boolean
  canStartPublish: boolean
  /** GitHub cannot be used, which is why both buttons are off. */
  githubOff: boolean
  onPublish: () => void
  onSaveDraft: () => void
  onTogglePreview: () => void
  previewUrl: null | string
  publishButton: React.RefObject<HTMLAnchorElement | HTMLButtonElement | null>
  showPreview: boolean
  showPreviewToggle: boolean
  state: PageState
}): React.JSX.Element {
  const t = useT()
  const previewLabel = t(showPreview ? 'hidePreview' : 'showPreview')
  return (
    <div className="pb-doc-controls">
      <ul className="pb-doc-controls__meta">
        <li>
          <strong>
            <StatusText draft={state.draft} status={state.status} />
          </strong>
        </li>
        {state.uncommitted && (
          <li>
            <strong>{t('notCommitted')}</strong>
          </li>
        )}
        {state.updatedAt && (
          <li>
            <span>{t('lastModified')}</span>
            <strong>
              <DateText date={state.updatedAt} />
            </strong>
          </li>
        )}
        {state.createdAt && (
          <li>
            <span>{t('created')}</span>
            <strong>
              <DateText date={state.createdAt} />
            </strong>
          </li>
        )}
      </ul>
      <div className="pb-doc-controls__actions">
        {previewUrl && showPreviewToggle && (
          <button
            aria-label={previewLabel}
            aria-pressed={showPreview}
            className="pb-icon-btn pb-preview-toggle"
            onClick={onTogglePreview}
            title={previewLabel}
            type="button"
          >
            <EyeIcon off={showPreview} />
          </button>
        )}
        {previewUrl && (
          <a
            aria-label={t('openPage')}
            className="pb-icon-btn"
            href={previewUrl}
            rel="noreferrer"
            target="_blank"
            title={t('openPageTitle')}
          >
            <ExternalLinkIcon />
          </a>
        )}
        <Button
          buttonStyle="secondary"
          disabled={!canSaveDraft}
          onClick={onSaveDraft}
          size="medium"
          tooltip={t(githubOff ? 'githubOffTooltip' : 'saveDraftTooltip')}
        >
          {t('saveDraft')}
        </Button>
        <Button
          disabled={!canStartPublish}
          onClick={onPublish}
          ref={publishButton}
          size="medium"
          tooltip={githubOff ? t('githubOffTooltip') : undefined}
        >
          {t('publish')}
        </Button>
      </div>
    </div>
  )
}
