'use client'

import { Form, toast, useForm, useFormModified, useModal } from '@payloadcms/ui'
import type { FormState } from 'payload'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import type { PageState } from '../pages/queries.js'
import { shownOrder, shownSections } from '../shared/order.js'
import type { FocusTarget } from '../shared/previewProtocol.js'
import type { DocumentContent, PreviewBreakpoint, SiteDocument, Theme } from '../types.js'
import {
  CANCEL_RESTORE_MODAL,
  DISCARD_MODAL,
  EditorConfirmations,
  STALE_MODAL,
} from './ConfirmModals.js'
import { ChangeHighlights } from './ChangeHighlights.js'
import { ConnectionNotices } from './ConnectionNotices.js'
import { EditorBanners, type RestoredVersion } from './EditorBanners.js'
import { EditorControls } from './EditorControls.js'
import { LocaleSwitch, ThemeSwitch } from './EditorSwitches.js'
import { useT } from './editorText.js'
import { LeaveGuard } from './LeaveGuard.js'
import { type EditorTab, PageForm } from './PageForm.js'
import {
  PageDocument,
  type ServerErrors,
  useFormStateRequest,
  useServerErrors,
} from './payloadAdapter.js'
import { usePreviewBridge } from './previewBridge.js'
import { PreviewPane } from './PreviewPane.js'
import { PublishDialog } from './PublishDialog.js'
import type { SectionMeta } from './sectionMetas.js'
import { canReorder, isEditable, showsSeo, unreportedSections } from './siteConnection.js'
import { useNotPublicTitles } from './useDocuments.js'
import { useEditorContent } from './useEditorContent.js'
import { usePageActions } from './usePageActions.js'
import { useRefresh } from './useRefresh.js'
import { useSiteConnection } from './useSiteConnection.js'
import { VersionsView } from './VersionsView.js'

import './editor.css'

export type PageEditorProps = {
  breakpoints: PreviewBreakpoint[]
  /** The `access` option: Save draft, Discard draft and Publish… are off without it. */
  canEdit: boolean
  /** The `access` option: Publish… and Unschedule are off without it. */
  canPublish: boolean
  /** The preview's saved-draft view, opened from its toolbar; null without a preview. */
  draftUrl: null | string
  /** Saves go to GitHub, so a save is live once the host rebuilds. */
  gitHosted: boolean
  /** This locale's values (no fallback): the form's data. */
  initialData: DocumentContent
  initialState: FormState
  /** The admin's locale; null without localization. */
  locale: null | string
  mediaPublicPath: string
  page: SiteDocument
  previewUrl: null | string
  /** A version loaded into the form (`?version=`), not saved yet: its content is `state.content`. */
  restoredFrom: RestoredVersion | null
  /** The `schedule` option is set: Publish… offers a time. */
  scheduleEnabled: boolean
  sections: SectionMeta[]
  /** Re-read by `router.refresh()` after a save. */
  state: PageState
}

/** A publish or schedule click, kept until it succeeds so the dialog can open with it again. */
type PublishRequest =
  | { kind: 'publish'; note: string }
  | { kind: 'schedule'; note: string; when: string }

/** Payload's form over this page's group in the schema collection; paths are content paths. */
export function PageEditor(props: PageEditorProps): React.JSX.Element {
  const { initialData, initialState, page } = props
  const serverErrors = useServerErrors()
  const requestFormState = useFormStateRequest(page.slug, serverErrors)
  const onChange = useCallback(
    ({ formState }: { formState: FormState }) => requestFormState(formState),
    [requestFormState],
  )
  // Refreshes bring a new `initialState`; the form loads it only when an action asks (restore,
  // discard), so a save's refresh cannot drop typing or field errors.
  const [formInitialState] = useState(initialState)
  return (
    <PageDocument initialData={initialData} initialState={initialState}>
      {/* A div, not a form: Enter in an input must not submit. */}
      <Form el="div" initialState={formInitialState} onChange={[onChange]}>
        <EditorBody {...props} serverErrors={serverErrors} />
      </Form>
    </PageDocument>
  )
}

function EditorBody({
  breakpoints,
  canEdit,
  canPublish,
  draftUrl,
  gitHosted,
  initialState,
  locale,
  mediaPublicPath,
  page,
  previewUrl,
  restoredFrom,
  scheduleEnabled,
  sections: metas,
  serverErrors,
  state,
}: PageEditorProps & { serverErrors: ServerErrors }) {
  const t = useT()
  const [tab, setTab] = useState<EditorTab>('content')
  const [view, setView] = useState<'edit' | 'versions'>('edit')
  const [showPreview, setShowPreview] = useState(true)
  // Expanded sections by id; the first starts open.
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    const [first] = shownOrder(page, state.content.order)
    return first ? { [first]: true } : {}
  })
  const [pendingRequest, setPendingRequest] = useState<PublishRequest | null>(null)
  const publishButton = useRef<HTMLAnchorElement | HTMLButtonElement>(null)
  const { setModified } = useForm()
  const { openModal } = useModal()
  const modified = useFormModified()
  // A restored version is a change until it is saved.
  const unchanged = !modified && !restoredFrom

  // The theme and the section order are not form fields. The editor's change is held until the
  // next page state lands (a save) and then dropped if the form is clean again; a reload
  // (restore, discard, cancel restore) drops it whatever the form says.
  const [pageChange, setPageChange] = useState<{ order?: string[]; theme?: Theme }>({})
  const dropPageChange = useCallback((): void => setPageChange({}), [])
  const { onLeave, refresh, refreshing } = useRefresh(
    initialState,
    restoredFrom?.id ?? null,
    dropPageChange,
  )
  const [knownState, setKnownState] = useState(state)
  if (knownState !== state) {
    setKnownState(state)
    if (!modified) {
      setPageChange({})
    }
  }
  const savedTheme = state.content.theme ?? state.themeDefault
  const theme = state.themeEnabled ? (pageChange.theme ?? savedTheme) : undefined
  const { themeDefault } = state
  // The same object while nothing changed, so the preview is not sent the same content again.
  const themeSetting = useMemo(
    () => (theme ? { defaultValue: themeDefault, value: theme } : undefined),
    [theme, themeDefault],
  )
  const changeTheme = (next: Theme): void => {
    setPageChange((current) => ({ ...current, theme: next }))
    setModified(true)
  }
  const storedOrder = pageChange.order ?? state.content.order
  const order = useMemo(() => shownOrder(page, storedOrder), [page, storedOrder])
  const orderedSections = shownSections(page, storedOrder)
  const changeOrder = (next: string[]): void => {
    setPageChange((current) => ({ ...current, order: next }))
    setModified(true)
  }

  const { documents, previewContent, sectionShapes, values } = useEditorContent({
    locale,
    mediaPublicPath,
    metas,
    order,
    page,
    stored: state.content,
    theme: themeSetting,
  })

  // Switch to the tab holding `path`, expanding its section if collapsed.
  const reveal = useCallback((path: string | undefined): void => {
    const [root, id] = path?.split('.') ?? []
    if (root === 'seo') {
      setTab('seo')
    } else if (root === 'sections' && id) {
      setTab('content')
      setOpen((current) => ({ ...current, [id]: true }))
    }
  }, [])

  // Section clicked in the preview: open it and scroll to it once rendered.
  const [scrollTarget, setScrollTarget] = useState<{ id: string } | null>(null)
  // A click on another page or global (the preview shows a page beside the global being edited) is not ours.
  const focusSection = useCallback(
    (id: string, target: FocusTarget): void => {
      const ours = target.kind === page.kind && (target.slug === null || target.slug === page.slug)
      if (ours && page.sections.some((section) => section.id === id)) {
        reveal(`sections.${id}`)
        setScrollTarget({ id })
      }
    },
    [page.kind, page.sections, page.slug, reveal],
  )
  // The preview gets unsaved content.
  const frame = useRef<HTMLIFrameElement>(null)
  const site = useSiteConnection({ locale, page, previewUrl })
  const editable = isEditable(site.connection)
  const seoOffered = showsSeo(site.connection)
  // Typed while the page was editable, then a new check found it not connected: still savable.
  const canSave = editable || modified
  const previewShown = showPreview && previewUrl !== null
  // Switched off, the frame stays while the site is not connected, as only it can connect.
  const frameUrl = previewShown || site.connection.status !== 'connected' ? previewUrl : null
  // The sections the site does not show, by id, named as their headings are.
  const hiddenSections = new Map(
    unreportedSections(site.connection, orderedSections).map(({ id, type }) => {
      const position = order.indexOf(id) + 1
      const label = sectionShapes.find(({ slug }) => slug === type)?.label ?? id
      return [id, `${position} · ${label}`]
    }),
  )
  // A hidden section's documents are not offered either.
  const notPublicDocuments = useNotPublicTitles(
    { sections: page.sections.filter(({ id }) => !hiddenSections.has(id)) },
    sectionShapes,
    { order, sections: values.sections },
    documents,
  )
  // One toast however many links are clicked.
  const notifyNavigationBlocked = useCallback((): void => {
    toast.info(t('previewStaysOnPage'), { id: 'git-pages-navigation-blocked' })
  }, [t])
  usePreviewBridge({
    content: previewContent,
    frame,
    onFocus: focusSection,
    onNavigationBlocked: notifyNavigationBlocked,
    onReport: site.onReport,
    previewUrl: frameUrl,
    target: page,
  })
  useEffect(() => {
    if (scrollTarget) {
      document
        .querySelector(`[data-section-panel="${CSS.escape(scrollTarget.id)}"]`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [scrollTarget])

  const actions = usePageActions({
    canSave,
    editable,
    gitHosted,
    hiddenSections,
    locale,
    order,
    page,
    refresh,
    restoredFrom,
    reveal,
    sectionShapes,
    seoOffered,
    serverErrors,
    state,
    theme,
  })
  const busy = actions.saving || refreshing

  // The kept note and time are about the content these replace.
  const cancelRestore = (): void => {
    setPendingRequest(null)
    refresh({ reload: true, version: null })
  }
  const discard = (): Promise<void> => {
    setPendingRequest(null)
    return actions.discard()
  }

  const runPublishRequest = async (request: PublishRequest): Promise<void> => {
    const succeeded = await (request.kind === 'publish'
      ? actions.publishNow(request.note)
      : actions.schedule(request.note, request.when))
    if (succeeded) {
      setPendingRequest(null)
    }
  }
  // A stale draft replaces the outside changes: ask first, once the dialog is out of the way.
  const requestPublish = (request: PublishRequest): void => {
    setPendingRequest(request)
    if (state.draft?.stale) {
      actions.closeDialog()
      openModal(STALE_MODAL)
    } else {
      void runPublishRequest(request)
    }
  }

  return (
    <>
      <header className="pb-doc-header">
        <h1>{page.label}</h1>
        <div className="pb-doc-header__tools">
          <LocaleSwitch />
          {theme && (
            <ThemeSwitch
              disabled={busy || !canEdit || !editable}
              onChange={changeTheme}
              theme={theme}
            />
          )}
          <nav className="pb-doc-tabs">
            <button aria-current={view === 'edit'} onClick={() => setView('edit')} type="button">
              {t('edit')}
            </button>
            <button
              aria-current={view === 'versions'}
              onClick={() => setView('versions')}
              type="button"
            >
              {t('versions')} <span className="pb-doc-tabs__count">{state.versionCount}</span>
            </button>
          </nav>
        </div>
      </header>

      <EditorBanners
        busy={busy}
        canEdit={canEdit}
        canPublish={canPublish}
        onCancelRestore={() => (modified ? openModal(CANCEL_RESTORE_MODAL) : cancelRestore())}
        onDiscard={() => openModal(DISCARD_MODAL)}
        onUnschedule={() => void actions.unschedule()}
        restoredFrom={restoredFrom}
        scheduleEnabled={scheduleEnabled}
        state={state}
      />

      <EditorControls
        canSaveDraft={
          canSave &&
          !(busy || unchanged || !canEdit || (Boolean(state.draft?.publishAt) && !canPublish))
        }
        canStartPublish={
          editable && !(busy || (unchanged && !state.draftSha) || !canEdit || !canPublish)
        }
        onPublish={actions.openDialog}
        onSaveDraft={() => void actions.saveDraft()}
        onTogglePreview={() => setShowPreview((shown) => !shown)}
        previewUrl={previewUrl}
        publishButton={publishButton}
        showPreview={showPreview}
        showPreviewToggle={view === 'edit'}
        state={state}
      />

      {actions.publishing && editable && (
        <PublishDialog
          busy={busy}
          canSchedule={scheduleEnabled}
          error={actions.publishError}
          initialNote={pendingRequest?.note ?? state.draft?.note ?? ''}
          initialWhen={pendingRequest?.kind === 'schedule' ? pendingRequest.when : ''}
          onClose={() => {
            setPendingRequest(null)
            actions.closeDialog()
            // The browser gives focus back only to a button that had it, not after a reopening.
            publishButton.current?.focus()
          }}
          onPublish={(note) => requestPublish({ kind: 'publish', note })}
          onSchedule={(note, when) => requestPublish({ kind: 'schedule', note, when })}
          pageLabel={page.label}
          showNote={gitHosted}
        />
      )}

      <EditorConfirmations
        hasUnsavedChanges={!unchanged}
        onCancelStale={actions.openDialog}
        onConfirmCancelRestore={cancelRestore}
        onConfirmDiscard={discard}
        onConfirmStale={async () => {
          if (pendingRequest) {
            await runPublishRequest(pendingRequest)
          }
        }}
        staleAction={pendingRequest?.kind ?? 'publish'}
      />
      <LeaveGuard active={!unchanged} onLeave={onLeave} />

      {view === 'versions' && (
        <VersionsView
          breakpoints={breakpoints}
          busy={busy}
          dirty={!unchanged}
          // A publish changes the file, so the versions are loaded again.
          key={state.sha}
          mediaPublicPath={mediaPublicPath}
          onRestore={(id) => {
            // The navigation loads the version into the form; nothing is saved yet.
            setPendingRequest(null)
            setModified(false)
            serverErrors.clear()
            setView('edit')
            refresh({ reload: true, version: id })
          }}
          page={page}
          previewUrl={previewUrl}
          sections={metas}
          themeDefault={state.themeEnabled ? state.themeDefault : undefined}
        />
      )}

      {/* Hidden, not unmounted, so the form and preview survive a look at Versions. */}
      {/* With a preview: form left, site right, like Payload's live preview. */}
      <div
        className={previewShown ? 'pb-layout pb-layout--preview' : 'pb-layout'}
        hidden={view !== 'edit'}
      >
        <PageForm
          changes={
            <ChangeHighlights
              locale={locale}
              page={page}
              published={state.published}
              sectionShapes={sectionShapes}
              values={values}
            />
          }
          editable={editable}
          hiddenIds={new Set(hiddenSections.keys())}
          notice={
            <ConnectionNotices
              connection={site.connection}
              hiddenSections={[...hiddenSections.values()]}
              kind={page.kind}
              notPublicDocuments={notPublicDocuments}
              onCheckAgain={site.checkAgain}
            />
          }
          onReorder={changeOrder}
          open={open}
          page={page}
          reorderable={page.reorder !== false && canReorder(site.connection) && canEdit && !busy}
          sections={orderedSections}
          sectionShapes={sectionShapes}
          seoOffered={seoOffered}
          setOpen={setOpen}
          setTab={setTab}
          tab={tab}
          values={values}
        />
        {frameUrl && (
          <PreviewPane
            breakpoints={breakpoints}
            concealed={!previewShown}
            draftUrl={draftUrl}
            frame={frame}
            frameKey={site.frameKey}
            onFrameLoad={site.onFrameLoad}
            url={frameUrl}
          />
        )}
      </div>
    </>
  )
}
