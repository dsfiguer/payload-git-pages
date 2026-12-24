'use client'

import { toast, useForm } from '@payloadcms/ui'
import { useState } from 'react'

import type { PageState } from '../pages/queries.js'
import type { SectionShape } from '../shared/fields.js'
import { asObject } from '../shared/objects.js'
import type { DraftState } from '../shared/status.js'
import type { GitPagesKey } from '../translations.js'
import type { SiteDocument, StoredContent, Theme } from '../types.js'
import { type ApiFailure, postJson, toastFailure, toastOffline, useApiUrls } from './api.js'
import type { RestoredVersion } from './EditorBanners.js'
import { formatWhen, useT } from './editorText.js'
import { pageFormValues } from './formValues.js'
import { addFieldErrors, type ServerErrors } from './payloadAdapter.js'
import type { Refresh } from './useRefresh.js'

type PageActionsInput = {
  /** Whether the draft can be saved: the editor offers fields, or has unsaved input from when it did. */
  canSave: boolean
  /** Whether the editor offers fields; without them nothing is published. */
  editable: boolean
  /** Saves go to GitHub, so a save is live once the host rebuilds. */
  gitHosted: boolean
  /** The names of the sections the site does not show, by id. */
  hiddenSections: ReadonlyMap<string, string>
  /** The admin's locale; null without localization. */
  locale: null | string
  /** The section ids as the editor shows them. */
  order: string[]
  page: SiteDocument
  refresh: Refresh
  restoredFrom: RestoredVersion | null
  /** Switches to the tab holding a content path. */
  reveal: (path: string | undefined) => void
  sectionShapes: readonly SectionShape[]
  /** Whether the SEO fields are offered. */
  seoOffered: boolean
  /** Field errors from the last failed action, kept on their fields until the value changes. */
  serverErrors: ServerErrors
  state: PageState
  /** The page's light/dark setting as the form shows it; undefined on a page without one. */
  theme: Theme | undefined
}

export type PageActions = {
  closeDialog: () => void
  discard: () => Promise<void>
  openDialog: () => void
  /** Why the server refused the publish dialog's note or time; shown in the reopened dialog. */
  publishError: null | string
  publishing: boolean
  /** Resolves with whether the page was published. */
  publishNow: (note: string) => Promise<boolean>
  saveDraft: () => Promise<void>
  saving: boolean
  /** Resolves with whether the page was scheduled. */
  schedule: (note: string, when: string) => Promise<boolean>
  unschedule: () => Promise<void>
}

/** Whether the server refused the publish dialog's note or time. */
const isAboutDialog = ({ code, errors }: ApiFailure): boolean =>
  code === 'past-time' || 'note' in errors

const isFieldPath = (path: string): boolean => /^(?:sections|seo)\./.test(path)

/** The section a content path is in; '' outside sections. */
const sectionIdOf = (path: string): string => {
  const [root, id] = path.split('.')
  return root === 'sections' ? (id ?? '') : ''
}

/** Save draft, publish, schedule, unschedule and discard, with their toasts and field errors. */
export const usePageActions = ({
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
}: PageActionsInput): PageActions => {
  const t = useT()
  const urls = useApiUrls()
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<null | string>(null)
  const [saving, setSaving] = useState(false)
  const { dispatchFields, getData, getFields, setModified, setProcessing, setSubmitted } = useForm()

  const readForm = (): StoredContent => pageFormValues(asObject(getData()), page, sectionShapes)

  /** The name of the hidden part a content path is in; undefined where its field is offered. */
  const hiddenNameOf = (path: string): string | undefined => {
    if (path.startsWith('seo.')) {
      return seoOffered ? undefined : t('seo')
    }
    return hiddenSections.get(sectionIdOf(path))
  }

  // Payload's field errors (content paths are form paths): show them and reveal the first.
  const showFailure = ({ errors, message }: ApiFailure): void => {
    const onFields = Object.entries(errors).filter(([path]) => isFieldPath(path))
    if (onFields.length > 0) {
      addFieldErrors({
        dispatchFields,
        errors: onFields.map(([path, fieldMessage]) => ({ message: fieldMessage, path })),
        fields: getFields(),
        serverErrors,
      })
      // Payload shows field errors once a form is submitted.
      setSubmitted(true)
    }
    const reason = message || errors.data || t('fixFields')
    const unseen = new Set(onFields.flatMap(([path]) => hiddenNameOf(path) ?? []))
    toast.error(
      unseen.size > 0
        ? `${reason} ${t('hiddenSectionErrors', { sections: [...unseen].join(', ') })}`
        : reason,
    )
    const visible = onFields.find(([path]) => hiddenNameOf(path) === undefined)
    reveal(visible?.[0])
  }

  const reopenDialog = ({ errors, message }: ApiFailure): void => {
    setPublishError(errors.note || message)
    setPublishing(true)
  }
  const closeDialog = (): void => {
    setPublishError(null)
    setPublishing(false)
  }

  /**
   * Posts this locale's form values (and `extra`) to `url`; field errors show on the fields, and
   * a refused note or time in the publish dialog.
   * Resolves with the answer, or null when the action failed.
   */
  const send = async <Data>(
    url: string,
    action: GitPagesKey,
    extra: Record<string, unknown>,
  ): Promise<Data | null> => {
    // Held here too, for a confirmation or dialog opened while the fields were offered.
    if (!(action === 'actionSave' ? canSave : editable)) {
      return null
    }
    setSaving(true)
    // Fields lock while the request runs, so what is saved is what the form shows.
    setProcessing(true)
    serverErrors.clear()
    const sent = readForm()
    try {
      const result = await postJson<Data>(url, {
        data: {
          ...sent,
          order,
          ...(theme ? { theme } : {}),
        },
        expectedDraftSha: state.draftSha,
        expectedSha: state.sha,
        from: restoredFrom?.id,
        locale,
        ...extra,
      })
      if (result.ok) {
        // An image upload that ends while the request runs still changes its locked field.
        setModified(JSON.stringify(readForm()) !== JSON.stringify(sent))
        setSubmitted(false)
        return result.data
      }
      if (result.status === 400) {
        ;(isAboutDialog(result.failure) ? reopenDialog : showFailure)(result.failure)
      } else {
        toastFailure(t, t(action), result)
      }
    } catch {
      toastOffline(t, t(action))
    } finally {
      setProcessing(false)
      setSaving(false)
    }
    return null
  }
  const afterSave = (): void => refresh(restoredFrom ? { version: null } : {})

  /** Stores this locale's values as the page's draft; the live page is untouched. */
  const saveDraft = async (): Promise<void> => {
    const data = await send<{ draft: DraftState | null; saved: boolean }>(
      urls.draft(page),
      'actionSave',
      {},
    )
    if (data) {
      afterSave()
      toast.success(t(!data.saved ? 'noChanges' : data.draft ? 'draftSaved' : 'draftRemoved'))
    }
  }

  /** Payload validates every locale, then the page file is written and the draft removed. */
  const publishNow = async (note: string): Promise<boolean> => {
    closeDialog()
    const data = await send<{ saved: boolean; sha: null | string }>(
      urls.publish(page),
      'actionPublish',
      { note },
    )
    if (data) {
      afterSave()
      toast.success(t(!data.saved ? 'noChanges' : gitHosted ? 'publishedGit' : 'publishedLocal'))
    }
    return data !== null
  }

  /** Stores the form, validated, as the draft to go live at `when` (a datetime-local value). */
  const schedule = async (note: string, when: string): Promise<boolean> => {
    closeDialog()
    const time = new Date(when)
    if (Number.isNaN(time.getTime())) {
      // The browser's input takes a year of five digits, which no date can be read from.
      setPublishError(t('publishAtTooFar'))
      setPublishing(true)
      return false
    }
    const data = await send<{ draft: { publishAt: string; sha: string } }>(
      urls.schedule(page),
      'actionSchedule',
      { note, publishAt: time.toISOString() },
    )
    if (data) {
      afterSave()
      toast.success(t('scheduledFor', { when: formatWhen(data.draft.publishAt) }))
    }
    return data !== null
  }

  /** A draft action without form data: unschedule or discard. */
  const draftAction = async (
    url: string,
    action: GitPagesKey,
    done: GitPagesKey,
    reload: boolean,
  ): Promise<void> => {
    let reloading = false
    setSaving(true)
    setProcessing(true)
    serverErrors.clear()
    try {
      const result = await postJson(url, { expectedDraftSha: state.draftSha })
      if (result.ok) {
        if (reload) {
          setModified(false)
          reloading = true
        }
        refresh({ reload })
        toast.success(t(done))
      } else {
        toastFailure(t, t(action), result)
      }
    } catch {
      toastOffline(t, t(action))
    } finally {
      // A reload replaces the form, so `useRefresh` unlocks the fields once it has landed.
      if (!reloading) {
        setProcessing(false)
      }
      setSaving(false)
    }
  }
  const unschedule = (): Promise<void> =>
    draftAction(urls.unschedule(page), 'actionUnschedule', 'unscheduled', false)
  const discard = (): Promise<void> =>
    draftAction(urls.draftDiscard(page), 'actionDiscard', 'draftDiscarded', true)

  return {
    closeDialog,
    discard,
    openDialog: () => setPublishing(true),
    publishError,
    publishing,
    publishNow,
    saveDraft,
    saving,
    schedule,
    unschedule,
  }
}
