'use client'

import {
  Banner,
  Button,
  ChevronIcon,
  ConfirmationModal,
  formatTimeToNow,
  Pill,
  ReactSelect,
  toast,
  useConfig,
  useModal,
  useTranslation,
} from '@payloadcms/ui'
import { formatDate } from '@payloadcms/ui/shared'
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'

import type { VersionListing } from '../pages/queries.js'
import { changedReferences, diffPage } from '../shared/diff.js'
import { defaultComparison } from '../shared/versionComparison.js'
import type { GitPagesKey } from '../translations.js'
import type { PreviewBreakpoint, SiteDocument, StoredContent } from '../types.js'
import { getJson, useApiUrls } from './api.js'
import { useLocalization, useSectionShapes } from './clientSections.js'
import { ContentPreview } from './ContentPreview.js'
import { DiffView } from './DiffView.js'
import { useT, withNodes } from './editorText.js'
import type { SectionMeta } from './sectionMetas.js'
import { moveBetweenTabs } from './tabKeys.js'
import { useDocuments, useDocumentTitle } from './useDocuments.js'

const CURRENT = 'current'
const RESTORE_MODAL = 'git-pages-restore-version'
const NO_CONTENT: StoredContent = { sections: {} }
const SUBVIEWS = ['changes', 'preview'] as const

const EMPTY_KEYS: Record<NonNullable<VersionListing['emptyReason']>, GitPagesKey> = {
  'git-unavailable': 'versionsNoGit',
  'no-repository': 'versionsNoRepo',
  'not-committed': 'versionsNotCommitted',
  'not-connected': 'versionsNotConnected',
  'not-published': 'versionsNotPublished',
}

/**
 * The commits that changed the document's file, newest first, in Payload's versions table. Picking
 * one opens Payload's compare layout: by default against the version before it.
 */
export function VersionsView({
  breakpoints,
  busy,
  dirty,
  mediaPublicPath,
  onRestore,
  page,
  previewUrl,
  readOnly,
  sections,
}: {
  breakpoints: PreviewBreakpoint[]
  /** A save is running: its result would replace a version restored meanwhile. */
  busy: boolean
  /** The form has unsaved edits, which a restore would replace. */
  dirty: boolean
  mediaPublicPath: string
  /** Loads the version into the editor, unsaved. */
  onRestore: (id: string) => void
  page: SiteDocument
  previewUrl: null | string
  /** The user cannot save, so a restored version could go nowhere. */
  readOnly: boolean
  sections: readonly SectionMeta[]
}): React.JSX.Element {
  const t = useT()
  const { i18n, t: payloadT } = useTranslation()
  const { config } = useConfig()
  const idPrefix = useId()
  const urls = useApiUrls()
  const { openModal } = useModal()
  const sectionShapes = useSectionShapes(page, sections)
  const { kind, slug } = page
  const documentRef = useMemo(() => ({ kind, slug }), [kind, slug])
  const localization = useLocalization()
  const [listing, setListing] = useState<VersionListing | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<null | string>(null)
  const [compare, setCompare] = useState<string>(CURRENT)
  const [subview, setSubview] = useState<(typeof SUBVIEWS)[number]>('changes')
  // Version contents by id, fetched on demand.
  const [contents, setContents] = useState<Record<string, StoredContent>>({})
  const [failedIds, setFailedIds] = useState<ReadonlySet<string>>(new Set())
  const requested = useRef(new Set<string>())

  useEffect(() => {
    let cancelled = false
    getJson<VersionListing>(urls.versions(documentRef))
      .then((result) => {
        if (cancelled) {
          return
        }
        if (result.ok) {
          setListing(result.data)
        } else {
          setFailed(true)
        }
      })
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [documentRef, urls])

  useEffect(() => {
    const wanted = [selected, compare].filter((id): id is string => !!id && id !== CURRENT)
    for (const id of wanted) {
      if (requested.current.has(id) || failedIds.has(id)) {
        continue
      }
      requested.current.add(id)
      getJson<{ content: StoredContent }>(urls.version(documentRef, id))
        .then((result) => {
          if (!result.ok) {
            throw new Error(result.failure.message)
          }
          setContents((known) => ({ ...known, [id]: result.data.content }))
        })
        .catch(() => {
          requested.current.delete(id)
          setFailedIds((known) => new Set(known).add(id))
          toast.error(t('couldNotLoadVersion'))
        })
    }
  }, [compare, documentRef, failedIds, selected, t, urls])

  const after = selected ? contents[selected] : undefined
  const before = compare === CURRENT ? (listing?.current ?? NO_CONTENT) : contents[compare]
  const diffOptions = useMemo(() => ({ language: i18n, localization, t }), [i18n, localization, t])
  const references = useMemo(
    () =>
      after && before ? changedReferences(page, sectionShapes, before, after, diffOptions) : {},
    [after, before, diffOptions, page, sectionShapes],
  )
  // Shown with ids at once; the titles come in when they are loaded.
  const { resolve } = useDocuments(references)
  const documentTitle = useDocumentTitle(resolve)
  const diffs = useMemo(
    () =>
      after && before
        ? diffPage(page, sectionShapes, before, after, { ...diffOptions, documentTitle })
        : null,
    [after, before, diffOptions, documentTitle, page, sectionShapes],
  )

  const dateOf = (date: string): string =>
    formatDate({ date, i18n, pattern: config.admin.dateFormat })

  const retryFailed = (): void => setFailedIds(new Set())

  const open = (id: string): void => {
    retryFailed()
    setSelected(id)
    setCompare(defaultComparison(listing?.versions ?? [], id, CURRENT))
  }

  const restore = (): void => {
    if (selected && !busy) {
      onRestore(selected)
    }
  }

  if (failed) {
    return <p className="pb-versions__empty">{t('couldNotLoadVersions')}</p>
  }
  if (!listing) {
    return <p className="pb-versions__empty">{t('loading')}</p>
  }

  const { current, emptyReason, uncommitted, versions } = listing
  const file = <code>{listing.file}</code>
  if (emptyReason) {
    return <p className="pb-versions__empty">{withNodes(t(EMPTY_KEYS[emptyReason]), { file })}</p>
  }

  // With uncommitted changes, or once the file is deleted, no version is the page as it is now.
  const currentId = uncommitted || current === null ? undefined : versions[0]?.id
  const shown = versions.find((version) => version.id === selected)

  if (!shown) {
    return (
      <div className="versions pb-versions">
        {uncommitted && (
          <Banner className="pb-banner">
            <span>{withNodes(t('versionsUncommitted'), { file })}</span>
          </Banner>
        )}
        <div className="table-wrap">
          <div className="table">
            <table cellPadding="0" cellSpacing="0">
              <thead>
                <tr>
                  <th>{t('versionSaved')}</th>
                  <th>{t('versionDescription')}</th>
                  <th>{t('versionAuthor')}</th>
                  <th>{payloadT('version:versionID')}</th>
                  <th>{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((version, index) => (
                  <tr className={`row-${index + 1}`} key={version.id}>
                    <td className="cell-saved">
                      <button
                        className="pb-versions__open"
                        onClick={() => open(version.id)}
                        type="button"
                      >
                        {dateOf(version.date)}
                      </button>
                    </td>
                    <td className="cell-description">{version.message}</td>
                    <td className="cell-author">{version.author}</td>
                    <td className="cell-id">{version.id.slice(0, 7)}</td>
                    <td className="cell-status">
                      {version.id === currentId && (
                        <Pill pillStyle="success" size="small">
                          {t('currentVersion')}
                        </Pill>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )
  }

  const compareOptions = [
    { label: t('publishedPage'), value: CURRENT },
    ...versions
      .filter((version) => version.id !== shown.id)
      .map((version) => ({
        label: `${dateOf(version.date)} · ${version.message || version.id.slice(0, 7)}`,
        value: version.id,
      })),
  ]
  const compareDate = versions.find((version) => version.id === compare)?.date

  return (
    <div className="view-version pb-versions">
      <div className="view-version-controls-top">
        <div className="view-version-controls-top__wrapper">
          <div className="pb-versions__title">
            <button className="pb-versions__back" onClick={() => setSelected(null)} type="button">
              <ChevronIcon direction="left" size="small" />
              {t('allVersions')}
            </button>
            <h2>{payloadT('version:compareVersions')}</h2>
          </div>
          <div className="view-version-controls-top__wrapper-actions">
            <div className="pb-doc-tabs" role="tablist">
              {SUBVIEWS.map((name) => (
                <button
                  aria-controls={`${idPrefix}-panel`}
                  aria-selected={subview === name}
                  id={`${idPrefix}-tab-${name}`}
                  key={name}
                  onClick={() => setSubview(name)}
                  onKeyDown={(event) => moveBetweenTabs(event, SUBVIEWS, subview, setSubview)}
                  role="tab"
                  tabIndex={subview === name ? 0 : -1}
                  type="button"
                >
                  {t(name)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="view-version-controls-bottom">
        <div className="view-version-controls-bottom__wrapper">
          <div className="view-version__version-from">
            <div className="view-version__version-from-labels">
              <span>{payloadT('version:comparingAgainst')}</span>
              {compareDate && (
                <span className="view-version__time-elapsed">
                  {formatTimeToNow({ date: compareDate, i18n })}
                </span>
              )}
            </div>
            <ReactSelect
              isClearable={false}
              onChange={(option) => {
                if (!Array.isArray(option) && typeof option.value === 'string') {
                  retryFailed()
                  setCompare(option.value)
                }
              }}
              options={compareOptions}
              value={compareOptions.find((option) => option.value === compare)}
            />
          </div>
          <div className="view-version__version-to">
            <div className="view-version__version-to-labels">
              <span>{payloadT('version:currentlyViewing')}</span>
              <span className="view-version__time-elapsed">
                {formatTimeToNow({ date: shown.date, i18n })}
              </span>
            </div>
            <div className="view-version__version-to-version">
              <div className="pb-versions__shown">
                <span>{dateOf(shown.date)}</span>
                {shown.id === currentId && (
                  <Pill pillStyle="success" size="small">
                    {t('currentVersion')}
                  </Pill>
                )}
              </div>
              <Button
                buttonStyle="pill"
                disabled={busy || readOnly || !contents[shown.id]}
                margin={false}
                onClick={() => (dirty ? openModal(RESTORE_MODAL) : restore())}
                size="small"
                tooltip={t('restoreTooltip')}
              >
                {t('restoreThisVersion')}
              </Button>
              <ConfirmationModal
                body={t('restoreBody')}
                confirmLabel={t('restore')}
                heading={t('restoreHeading')}
                modalSlug={RESTORE_MODAL}
                onConfirm={restore}
              />
            </div>
          </div>
        </div>
      </div>
      <div
        aria-labelledby={`${idPrefix}-tab-${subview}`}
        className={subview === 'changes' ? 'view-version__diff-wrap' : 'pb-versions__preview'}
        id={`${idPrefix}-panel`}
        role="tabpanel"
      >
        {failedIds.has(shown.id) || (subview === 'changes' && failedIds.has(compare)) ? (
          <p className="pb-versions__empty">{t('couldNotLoadVersion')}</p>
        ) : subview === 'changes' ? (
          diffs ? (
            <DiffView diffs={diffs} mediaPublicPath={mediaPublicPath} />
          ) : (
            <p className="pb-versions__empty">{t('loading')}</p>
          )
        ) : !after ? (
          <p className="pb-versions__empty">{t('loading')}</p>
        ) : previewUrl ? (
          <ContentPreview
            breakpoints={breakpoints}
            content={after}
            draftUrl={null}
            mediaPublicPath={mediaPublicPath}
            page={page}
            previewUrl={previewUrl}
            sections={sections}
          />
        ) : (
          <p className="pb-versions__empty">{t('noPreviewURL')}</p>
        )}
      </div>
    </div>
  )
}
