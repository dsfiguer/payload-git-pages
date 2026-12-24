'use client'

import {
  ChevronIcon,
  Popup,
  PopupList,
  useConfig,
  useForm,
  useFormProcessing,
  useLocale,
  useTranslation,
} from '@payloadcms/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js'
import React, { useEffect, useTransition } from 'react'

import { THEMES } from '../shared/theme.js'
import type { Theme } from '../types.js'
import { useT } from './editorText.js'
import { groupLabelFor } from './groupLabel.js'

/**
 * Switches the admin's locale like Payload's own locale menu: the `locale` search param, so the
 * menu and this one stay in step. Nothing without localization. The data-locale marker is how
 * LeaveGuard recognises a locale click and asks before leaving unsaved changes.
 */
export function LocaleSwitch(): React.JSX.Element | null {
  const t = useT()
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const current = useLocale()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [switching, startSwitching] = useTransition()
  const { setProcessing } = useForm()
  const processing = useFormProcessing()
  // Fields are read-only until the other language is there, so nothing typed meanwhile is lost.
  useEffect(() => {
    // Again when a save that was still running ends and unlocks them.
    if (switching && !processing) {
      setProcessing(true)
    }
  }, [processing, setProcessing, switching])
  useEffect(() => (switching ? () => setProcessing(false) : undefined), [setProcessing, switching])
  const { localization } = config
  if (!localization) {
    return null
  }
  const labelOf = (locale: (typeof localization.locales)[number]): string =>
    groupLabelFor(locale.label, i18n.language)
  const currentLocale = localization.locales.find(({ code }) => code === current?.code)
  const select = (code: string): void => {
    const params = new URLSearchParams(searchParams?.toString())
    params.set('locale', code)
    startSwitching(() => router.push(`${pathname}?${params.toString()}`))
  }
  return (
    <Popup
      button={
        <span aria-busy={switching} className="pb-switch pb-switch--menu" title={t('language')}>
          <span className="pb-visually-hidden">{t('language')}: </span>
          {currentLocale ? labelOf(currentLocale) : (current?.code ?? '')}
          <ChevronIcon />
        </span>
      }
      buttonType="custom"
      horizontalAlign="right"
      render={({ close }) => (
        <PopupList.ButtonGroup>
          {localization.locales.map((locale) => (
            <PopupList.Button
              active={locale.code === current?.code}
              disabled={locale.code === current?.code}
              key={locale.code}
              onClick={() => {
                close()
                select(locale.code)
              }}
            >
              {labelOf(locale)}&nbsp;
              <span data-locale={locale.code}>({locale.code})</span>
            </PopupList.Button>
          ))}
        </PopupList.ButtonGroup>
      )}
      size="fit-content"
    />
  )
}

/** The page's light/dark setting as two buttons. */
export function ThemeSwitch({
  disabled,
  onChange,
  theme,
}: {
  disabled: boolean
  onChange: (theme: Theme) => void
  theme: Theme
}): React.JSX.Element {
  const t = useT()
  return (
    // A fieldset would bring its own border and padding.
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
    <div aria-label={t('themeLabel')} className="pb-switch pb-switch--segments" role="group">
      {THEMES.map((option) => (
        <button
          aria-pressed={theme === option}
          disabled={disabled}
          key={option}
          onClick={() => {
            if (option !== theme) {
              onChange(option)
            }
          }}
          type="button"
        >
          {t(option === 'light' ? 'themeLight' : 'themeDark')}
        </button>
      ))}
    </div>
  )
}
