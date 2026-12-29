'use client'

/*
 * The ARIA combobox pattern: the input keeps focus and names the active option through
 * aria-activedescendant, so the list and its options take no focus or key handlers of their own,
 * and a native datalist can neither group nor style the suggestions.
 */
/* oxlint-disable jsx-a11y/prefer-tag-over-role, jsx-a11y/interactive-supports-focus, jsx-a11y/click-events-have-key-events */

import { FieldError, FieldLabel, useField, useLocale } from '@payloadcms/ui'
import type { TextFieldClientProps } from 'payload'
import React, { useEffect, useId, useState } from 'react'

import type { LinkTargetEntry } from '../shared/links.js'
import { useT } from './editorText.js'
import { useLinkTargets } from './linkTargets.js'

const isPage = ({ group }: LinkTargetEntry): boolean => group === 'pages'
const isOther = ({ group }: LinkTargetEntry): boolean => group === 'other'

const matches = ({ label, url }: LinkTargetEntry, query: string): boolean =>
  label.toLowerCase().includes(query) || url.toLowerCase().includes(query)

/**
 * A link's URL: a text input with a dropdown of the site's pages and other links, filtered as
 * you type. Any URL can still be typed in, so the dropdown only suggests.
 */
export const LinkUrlField = ({
  field,
  path,
  readOnly,
}: TextFieldClientProps): React.JSX.Element => {
  const t = useT()
  const locale = useLocale()?.code
  const targets = useLinkTargets(locale)
  const {
    disabled: formDisabled,
    errorMessage,
    path: fieldPath,
    setValue,
    showError,
    value,
  } = useField<string>({ potentiallyStalePath: path })
  const fieldId = `field-${fieldPath.replace(/\./g, '__')}`
  const url = typeof value === 'string' ? value : ''
  const baseId = useId()
  const listId = `${baseId}-list`
  const optionId = (index: number): string => `${baseId}-option-${index}`
  const [open, setOpen] = useState(false)
  // What the dropdown filters by: empty until typing starts, so opening it shows every target.
  const [filter, setFilter] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const locked = Boolean(readOnly) || formDisabled

  const query = filter.trim().toLowerCase()
  const options = [...targets.filter(isPage), ...targets.filter(isOther)].filter((target) =>
    matches(target, query),
  )
  const groups = [
    { key: 'pages', label: t('linkTargetsPages'), entries: options.filter(isPage) },
    { key: 'other', label: t('linkTargetsOther'), entries: options.filter(isOther) },
  ]
  const expanded = open && !locked && options.length > 0

  useEffect(() => {
    document.getElementById(`${baseId}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex, baseId])

  const show = (): void => {
    if (!locked) {
      setOpen(true)
    }
  }
  const hide = (): void => {
    setOpen(false)
    setFilter('')
    setActiveIndex(-1)
  }
  const pick = (target: LinkTargetEntry): void => {
    if (locked) {
      return
    }
    setValue(target.url)
    hide()
  }
  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (locked) {
      return
    }
    const active = options[activeIndex]
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      show()
      setActiveIndex((current) =>
        expanded && current >= 0
          ? (current + step + options.length) % options.length
          : step === 1
            ? 0
            : options.length - 1,
      )
    } else if (event.key === 'Enter' && expanded && active) {
      event.preventDefault()
      pick(active)
    } else if (event.key === 'Escape' && expanded) {
      // Closes the dropdown only, not a drawer or dialog around the field.
      event.preventDefault()
      event.stopPropagation()
      hide()
    }
  }

  const rows = groups.map(({ entries, key, label }) => ({
    entries: entries.map((target) => ({ index: options.indexOf(target), target })),
    key,
    label,
  }))
  return (
    <div
      className={['field-type', 'text', 'pb-link-url', showError && 'error']
        .filter(Boolean)
        .join(' ')}
      id={fieldId}
    >
      <FieldLabel
        htmlFor={`${fieldId}-input`}
        label={field.label}
        path={fieldPath}
        required={field.required}
      />
      <div className="field-type__wrap">
        <FieldError message={errorMessage} path={fieldPath} showError={showError} />
        <input
          aria-activedescendant={expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-autocomplete="list"
          aria-controls={expanded ? listId : undefined}
          aria-expanded={expanded}
          autoComplete="off"
          disabled={formDisabled}
          id={`${fieldId}-input`}
          onBlur={hide}
          onChange={(event) => {
            setValue(event.target.value)
            setFilter(event.target.value)
            setActiveIndex(-1)
            show()
          }}
          onClick={show}
          onFocus={show}
          onKeyDown={onKeyDown}
          readOnly={locked}
          role="combobox"
          spellCheck={false}
          type="text"
          value={url}
        />
        {expanded && (
          // Mouse down on the list must not blur the input, or the list closes before the click.
          <div
            aria-label={t('linkSuggestions')}
            className="pb-link-url__list"
            id={listId}
            onMouseDown={(event) => event.preventDefault()}
            role="listbox"
          >
            {rows.map(({ entries, key, label }) =>
              entries.length > 0 ? (
                <div aria-labelledby={`${baseId}-${key}`} key={key} role="group">
                  <div className="pb-link-url__group" id={`${baseId}-${key}`} role="presentation">
                    {label}
                  </div>
                  {entries.map(({ index, target }) => (
                    <div
                      aria-current={target.url === url}
                      aria-selected={index === activeIndex}
                      className="pb-link-url__option"
                      data-active={index === activeIndex}
                      id={optionId(index)}
                      key={`${key}:${target.url}:${target.label}`}
                      onClick={() => pick(target)}
                      onMouseMove={() => setActiveIndex(index)}
                      role="option"
                    >
                      <span>{target.label}</span>
                      <span className="pb-link-url__url">{target.url}</span>
                    </div>
                  ))}
                </div>
              ) : null,
            )}
          </div>
        )}
      </div>
    </div>
  )
}
