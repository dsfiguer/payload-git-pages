'use client'

import { Button } from '@payloadcms/ui'
import React, { useEffect, useId, useRef, useState } from 'react'

import { NOTE_MAX_LENGTH } from '../shared/commitMessage.js'
import { useT } from './editorText.js'

const pad = (part: number): string => String(part).padStart(2, '0')

/** `<input type="datetime-local">`'s value for a date, in local time. */
export const localInputValue = (date: Date): string => {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** With a maximum, the browser stops the year at four digits. */
const LATEST = '9999-12-31T23:59'

type Timing = 'later' | 'now'

/**
 * Publish…'s dialog: an optional change note where one is kept, then publishing now or, with scheduling on, later
 * at a picked time. Mounted on open, so the note starts from the draft's and the earliest time is
 * the viewer's now.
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
  pageLabel,
  showNote,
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
  pageLabel: string
  /** Off for local files: the note is a commit message, and the plugin does not commit those. */
  showNote: boolean
}): React.JSX.Element {
  const t = useT()
  const id = useId()
  const [note, setNote] = useState(initialNote)
  const [when, setWhen] = useState(initialWhen)
  const [timing, setTiming] = useState<Timing>(canSchedule && initialWhen ? 'later' : 'now')
  const [earliest] = useState(() => localInputValue(new Date()))
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => ref.current?.showModal(), [])
  const later = timing === 'later'
  const timings: { help: string; label: string; value: Timing }[] = [
    { help: t('publishTimingNowHelp'), label: t('publishTimingNow'), value: 'now' },
    { help: t('publishTimingLaterHelp'), label: t('publishTimingLater'), value: 'later' },
  ]
  return (
    <dialog aria-labelledby={`${id}-title`} className="pb-publish" onClose={onClose} ref={ref}>
      <header className="pb-publish__header">
        <h2 id={`${id}-title`}>{t('publishThisChange')}</h2>
        <p>{pageLabel}</p>
      </header>

      {showNote && (
        <div className="pb-publish__field">
          <label htmlFor={`${id}-note`}>{t('publishNote')}</label>
          <textarea
            aria-describedby={`${id}-note-help`}
            id={`${id}-note`}
            maxLength={NOTE_MAX_LENGTH}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t('publishNotePlaceholder')}
            rows={3}
            value={note}
          />
          <div className="pb-publish__help">
            <span id={`${id}-note-help`}>{t('publishNoteHelp')}</span>
            <span aria-hidden="true">{`${note.length}/${NOTE_MAX_LENGTH}`}</span>
          </div>
        </div>
      )}

      {canSchedule && (
        <fieldset className="pb-publish__timing">
          <legend>{t('publishTiming')}</legend>
          {timings.map(({ help, label, value }) => (
            <label className="pb-publish__option" key={value}>
              <input
                aria-describedby={`${id}-${value}-help`}
                aria-label={label}
                checked={timing === value}
                name={`${id}-timing`}
                onChange={() => setTiming(value)}
                type="radio"
                value={value}
              />
              <span>
                <strong>{label}</strong>
                <small id={`${id}-${value}-help`}>{help}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {canSchedule && later && (
        <div className="pb-publish__field">
          <label htmlFor={`${id}-when`}>{t('publishAt')}</label>
          <input
            aria-describedby={`${id}-when-help`}
            id={`${id}-when`}
            max={LATEST}
            min={earliest}
            onChange={(event) => setWhen(event.target.value)}
            type="datetime-local"
            value={when}
          />
          <div className="pb-publish__help" id={`${id}-when-help`}>
            {t('publishAtHelp', { zone: new Intl.DateTimeFormat().resolvedOptions().timeZone })}
          </div>
        </div>
      )}

      {error && (
        <p className="pb-publish__error" role="alert">
          {error}
        </p>
      )}

      <footer className="pb-publish__actions">
        <Button buttonStyle="secondary" margin={false} onClick={() => ref.current?.close()}>
          {t('cancel')}
        </Button>
        {later ? (
          <Button disabled={!when || busy} margin={false} onClick={() => onSchedule(note, when)}>
            {t('schedule')}
          </Button>
        ) : (
          <Button disabled={busy} margin={false} onClick={() => onPublish(note)}>
            {t('publishNow')}
          </Button>
        )}
      </footer>
    </dialog>
  )
}
