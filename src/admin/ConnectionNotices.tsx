'use client'

import { Banner, Button } from '@payloadcms/ui'
import React from 'react'

import type { DocumentKind } from '../types.js'
import { useT } from './editorText.js'
import type { SiteConnection } from './siteConnection.js'

/** Above the fields: how the check of the site stands, and which sections it leaves out. */
export function ConnectionNotices({
  connection,
  hiddenSections,
  kind,
  onCheckAgain,
}: {
  connection: SiteConnection
  /** The names of the sections the site does not show. */
  hiddenSections: readonly string[]
  kind: DocumentKind
  onCheckAgain: () => void
}): null | React.JSX.Element {
  const t = useT()
  const checkAgain = (
    <span className="pb-banner__actions">
      <Button buttonStyle="secondary" margin={false} onClick={onCheckAgain} size="small">
        {t('checkAgain')}
      </Button>
    </span>
  )

  if (connection.status === 'checking') {
    return <output className="pb-connection">{t('checkingConnection')}</output>
  }
  if (connection.status === 'not-connected') {
    return connection.cause === 'no-preview' ? (
      <Banner className="pb-banner">
        <span>{t('notConnectedNoPreview')}</span>
      </Banner>
    ) : (
      <Banner className="pb-banner">
        <span>
          {t('notConnected')} {t(kind === 'page' ? 'notConnectedPage' : 'notConnectedGlobal')}{' '}
          {t('notConnectedOrigin')}
        </span>
        {checkAgain}
      </Banner>
    )
  }
  if (connection.status === 'unreachable') {
    return (
      <Banner className="pb-banner">
        <span>{t('siteUnreachable')}</span>
        {checkAgain}
      </Banner>
    )
  }
  return hiddenSections.length > 0 ? (
    <Banner className="pb-banner">
      <span>{t('hiddenSections', { sections: hiddenSections.join(', ') })}</span>
    </Banner>
  ) : null
}
