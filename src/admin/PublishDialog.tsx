'use client'

import { Button } from '@payloadcms/ui'
import React, { useEffect, useRef, useState } from 'react'

import { NOTE_MAX_LENGTH } from '../shared/commitMessage.js'
import { useT } from './editorText.js'

const pad = (part: number): string => String(part).padStart(2, '0')

/** `<input type="datetime-local">`'s value for a date, in local time. */
const localInputValue = (date: Date): string => {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Publish…'s dialog: an optional change note, then Publish now, or Schedule at a picked time.
 * Mounted on open, so the note starts from the draft's and the earliest time is the viewer's now.
 */
export function PublishDialog({
  busy,
  canSchedule,
  error,
  initialNote,
  initialWhen,
  onClose,
  onPublish,
  onSchedule,
}: {
  busy: boolean
  canSchedule: boolean
  /** Why the server refused the note or the time; null on a first try. */
  error: null | string
  initialNote: string
  /** A datetime-local value, or empty for none. */
  initialWhen: string
  /** Closed without publishing, by Cancel or Escape. */
  onClose: () => void
  onPublish: (note: string) => void
  /** `when`: a datetime-local value. */
  onSchedule: (note: string, when: string) => void
}): React.JSX.Element {
  const t = useT()
  const [note, setNote] = useState(initialNote)
  const [when, setWhen] = useState(initialWhen)
  const [earliest] = useState(() => localInputValue(new Date()))
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  return (
    <dialog aria-labelledby="pb-publish-title" className="pb-schedule" onClose={onClose} ref={ref}>
      <h4 id="pb-publish-title">{t('publishThisChange')}</h4>
      <label className="pb-schedule__field">
        {t('publishNote')}
        <input
          aria-label={t('publishNote')}
          maxLength={NOTE_MAX_LENGTH}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t('publishNotePlaceholder')}
          type="text"
          value={note}
        />
        <small>{t('publishNoteHelp')}</small>
      </label>
      {canSchedule && (
        <label className="pb-schedule__field">
          {t('publishAt')}
          <input
            aria-label={t('publishAt')}
            min={earliest}
            onChange={(event) => setWhen(event.target.value)}
            type="datetime-local"
            value={when}
          />
        </label>
      )}
      {error && (
        <p className="pb-schedule__error" role="alert">
          {error}
        </p>
      )}
      <div className="pb-schedule__actions">
        <Button
          buttonStyle="secondary"
          margin={false}
          onClick={() => ref.current?.close()}
          size="small"
        >
          {t('cancel')}
        </Button>
        {canSchedule && (
          <Button
            buttonStyle="secondary"
            disabled={!when || busy}
            margin={false}
            onClick={() => onSchedule(note, when)}
            size="small"
          >
            {t('schedule')}
          </Button>
        )}
        <Button disabled={busy} margin={false} onClick={() => onPublish(note)} size="small">
          {t('publishNow')}
        </Button>
      </div>
    </dialog>
  )
}
