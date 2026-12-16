'use client'

import { Button, ConfirmationModal, toast, useModal } from '@payloadcms/ui'
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'

import type { VersionItem } from '../pages/queries.js'
import { diffPage } from '../shared/diff.js'
import type { PreviewBreakpoint, SiteDocument, StoredContent, Theme } from '../types.js'
import { getJson, useApiUrls } from './api.js'
import { useLocalization, useSectionShapes } from './clientSections.js'
import { ContentPreview } from './ContentPreview.js'
import { DiffView } from './DiffView.js'
import { useT } from './editorText.js'
import type { SectionMeta } from './sectionMetas.js'

const CURRENT = 'current'
const RESTORE_MODAL = 'git-pages-restore-version'
const NO_CONTENT: StoredContent = { sections: {} }

type Listing = { current: null | StoredContent; versions: VersionItem[] }

/** The commits that changed the page's file, newest first; each compares against the saved page. */
export function VersionsView({
  breakpoints,
  dirty,
  draftUrl,
  mediaPublicPath,
  onRestore,
  page,
  previewUrl,
  sections,
  themeDefault,
}: {
  breakpoints: PreviewBreakpoint[]
  /** The form has unsaved edits, which a restore would replace. */
  dirty: boolean
  draftUrl: null | string
  mediaPublicPath: string
  /** Loads the version into the editor, unsaved. */
  onRestore: (id: string) => void
  page: SiteDocument
  previewUrl: null | string
  sections: readonly SectionMeta[]
  /** The default theme of a page with a light/dark setting; undefined on a page without one. */
  themeDefault: Theme | undefined
}): React.JSX.Element {
  const t = useT()
  const idPrefix = useId()
  const urls = useApiUrls()
  const { openModal } = useModal()
  const sectionShapes = useSectionShapes(page, sections)
  const { kind, slug } = page
  const documentRef = useMemo(() => ({ kind, slug }), [kind, slug])
  const localization = useLocalization()
  const [listing, setListing] = useState<Listing | null>(null)
  const [failed, setFailed] = useState(false)
  const [selected, setSelected] = useState<null | string>(null)
  const [compare, setCompare] = useState<string>(CURRENT)
  const [subview, setSubview] = useState<'changes' | 'preview'>('changes')
  // Version contents by id, fetched on demand.
  const [contents, setContents] = useState<Record<string, StoredContent>>({})
  const requested = useRef(new Set<string>())

  useEffect(() => {
    let cancelled = false
    getJson<Listing>(urls.versions(documentRef))
      .then((result) => {
        if (cancelled) {
          return
        }
        if (result.ok) {
          setListing(result.data)
          setSelected((current) => current ?? result.data.versions[0]?.id ?? null)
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
      if (requested.current.has(id)) {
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
          toast.error(t('couldNotLoadVersion'))
        })
    }
  }, [compare, documentRef, selected, t, urls])

  const after = selected ? contents[selected] : undefined
  const before = compare === CURRENT ? (listing?.current ?? NO_CONTENT) : contents[compare]
  const diffs = useMemo(
    () =>
      after && before ? diffPage(page, sectionShapes, before, after, { localization, t }) : null,
    [after, before, page, sectionShapes, localization, t],
  )

  const restore = (): void => {
    if (selected) {
      onRestore(selected)
    }
  }

  if (failed) {
    return <p className="pb-empty">{t('couldNotLoadVersions')}</p>
  }
  if (!listing) {
    return <p className="pb-empty">{t('loading')}</p>
  }
  if (listing.versions.length === 0) {
    return <p className="pb-empty">{t('noVersions')}</p>
  }

  return (
    <div className="pb-versions">
      <aside className="pb-versions__list">
        <ul>
          {listing.versions.map((version) => (
            <li key={version.id}>
              <button
                aria-current={version.id === selected}
                onClick={() => setSelected(version.id)}
                type="button"
              >
                <strong>{version.message || version.id.slice(0, 7)}</strong>
                <span>
                  {version.author} · {new Date(version.date).toLocaleString()}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <div className="pb-versions__detail">
        <div className="pb-versions__bar">
          <label>
            {t('compare')}{' '}
            <select onChange={(event) => setCompare(event.target.value)} value={compare}>
              <option value={CURRENT}>{t('savedPage')}</option>
              {listing.versions
                .filter((version) => version.id !== selected)
                .map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.message || version.id.slice(0, 7)} ·{' '}
                    {new Date(version.date).toLocaleString()}
                  </option>
                ))}
            </select>
          </label>
          <div className="pb-doc-tabs" role="tablist">
            {(['changes', 'preview'] as const).map((name) => (
              <button
                aria-controls={`${idPrefix}-panel`}
                aria-selected={subview === name}
                id={`${idPrefix}-tab-${name}`}
                key={name}
                onClick={() => setSubview(name)}
                role="tab"
                type="button"
              >
                {t(name)}
              </button>
            ))}
          </div>
          <Button
            disabled={!selected}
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
        <div
          aria-labelledby={`${idPrefix}-tab-${subview}`}
          id={`${idPrefix}-panel`}
          role="tabpanel"
        >
          {!after ? (
            <p className="pb-empty">{t('loading')}</p>
          ) : subview === 'changes' ? (
            diffs && <DiffView diffs={diffs} />
          ) : previewUrl ? (
            <ContentPreview
              breakpoints={breakpoints}
              content={after}
              draftUrl={draftUrl}
              mediaPublicPath={mediaPublicPath}
              page={page}
              previewUrl={previewUrl}
              sections={sections}
              themeDefault={themeDefault}
            />
          ) : (
            <p className="pb-empty">{t('noPreviewURL')}</p>
          )}
        </div>
      </div>
    </div>
  )
}
