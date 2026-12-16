'use client'

/* oxlint-disable next/no-img-element -- the images come from the plugin's media route, not a path next/image can optimize */

import { Button, FieldError, FieldLabel, TextInput, useField } from '@payloadcms/ui'
import type { JSONFieldClientProps } from 'payload'
import React, { useRef, useState } from 'react'

import type { ImageValue } from '../types.js'
import { getJson, request, useApiUrls } from './api.js'
import { useT } from './editorText.js'
import { useMediaUrl } from './media.js'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif'

const percentOf = (fraction: number): number =>
  Math.min(100, Math.max(0, Math.round(fraction * 100)))

const megabytes = (bytes: number): number => Math.round((bytes / 1024 / 1024) * 10) / 10

/** The natural size of an image, once it has loaded. */
const sizeOf = (url: string): Promise<{ height: number; width: number }> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    image.addEventListener('load', () =>
      resolve({ height: image.naturalHeight, width: image.naturalWidth }),
    )
    image.addEventListener('error', reject)
    image.src = url
  })

/**
 * An image field's input: uploads an image into the media folder, or picks one already there,
 * and edits its alt text and focal point. Stores an `ImageValue`. `maxBytes` and `publicPath`
 * are the `media` options, passed as the component's clientProps.
 */
export const ImageField = ({
  field,
  maxBytes,
  path,
  publicPath,
  readOnly,
}: { maxBytes: number; publicPath: string } & JSONFieldClientProps): React.JSX.Element => {
  const t = useT()
  const urls = useApiUrls()
  const mediaUrl = useMediaUrl(publicPath)
  const {
    disabled: formDisabled,
    errorMessage,
    setValue,
    showError,
    value,
  } = useField<ImageValue | null>({
    potentiallyStalePath: path,
  })
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  // File names in the media folder while the picker is open.
  const [library, setLibrary] = useState<null | string[]>(null)
  // The form locks its fields while an action runs.
  const locked = Boolean(readOnly) || formDisabled
  const disabled = busy || locked

  const set = (next: Pick<ImageValue, 'height' | 'src' | 'width'>): void =>
    setValue({ alt: '', focalX: null, focalY: null, ...next } satisfies ImageValue)

  const run = async (action: () => Promise<void>): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    try {
      await action()
    } catch {
      setFailure(t('uploadFailed'))
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File): Promise<void> =>
    run(async () => {
      if (file.size > maxBytes) {
        setFailure(t('imageTooLarge', { mb: megabytes(maxBytes) }))
        return
      }
      const result = await request<{ height?: number; src?: string; width?: number }>(
        urls.media(),
        {
          body: file,
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          method: 'POST',
        },
      )
      if (!result.ok) {
        setFailure(result.failure.message || t('uploadFailed'))
        return
      }
      const { height, src, width } = result.data
      if (!src) {
        setFailure(t('uploadFailed'))
        return
      }
      set({ height: height ?? null, src, width: width ?? null })
    })

  const openLibrary = (): Promise<void> =>
    run(async () => {
      const result = await getJson<{ files: string[] }>(urls.media())
      if (!result.ok) {
        throw new Error(String(result.status))
      }
      setLibrary(result.data.files)
    })

  const choose = (file: string): Promise<void> =>
    run(async () => {
      const src = `${publicPath}/${file}`
      set({ ...(await sizeOf(mediaUrl(src))), src })
      setLibrary(null)
    })

  const setFocalPoint = (event: React.MouseEvent<HTMLButtonElement>): void => {
    if (!value || locked) {
      return
    }
    const box = event.currentTarget.getBoundingClientRect()
    setValue({
      ...value,
      focalX: percentOf((event.clientX - box.left) / box.width),
      focalY: percentOf((event.clientY - box.top) / box.height),
    })
  }

  return (
    <div
      className={['field-type', 'image', showError && 'error'].filter(Boolean).join(' ')}
      id={`field-${path.replace(/\./g, '__')}`}
    >
      <FieldLabel label={field.label} path={path} required={field.required} />
      <FieldError
        message={failure ?? errorMessage}
        path={path}
        showError={Boolean(failure) || showError}
      />
      <input
        accept={ACCEPT}
        aria-label={t('uploadAnImage')}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) {
            void upload(file)
          }
        }}
        ref={input}
        type="file"
      />
      <div className="pb-image">
        {value ? (
          <div className="pb-image__tile">
            <button
              aria-label={t('focalPoint')}
              className="pb-image__focal"
              disabled={locked}
              onClick={setFocalPoint}
              title={t('focalPointTitle')}
              type="button"
            >
              <img alt={value.alt} src={mediaUrl(value.src)} />
              {value.focalX != null && value.focalY != null && (
                <span
                  aria-hidden
                  className="pb-image__dot"
                  style={{ left: `${value.focalX}%`, top: `${value.focalY}%` }}
                />
              )}
            </button>
          </div>
        ) : (
          <button
            className="pb-image__tile pb-image__tile--empty"
            disabled={disabled}
            onClick={() => input.current?.click()}
            type="button"
          >
            {t(busy ? 'uploading' : 'uploadImage')}
          </button>
        )}
        <div className="pb-image__actions">
          {value && (
            <Button
              buttonStyle="secondary"
              disabled={disabled}
              onClick={() => input.current?.click()}
              size="small"
            >
              {t(busy ? 'uploading' : 'replace')}
            </Button>
          )}
          <Button
            buttonStyle="secondary"
            disabled={disabled}
            onClick={() => (library ? setLibrary(null) : void openLibrary())}
            size="small"
          >
            {t(library ? 'close' : 'chooseExisting')}
          </Button>
          {value && (
            <Button
              buttonStyle="secondary"
              disabled={locked}
              onClick={() => setValue(null)}
              size="small"
            >
              {t('remove')}
            </Button>
          )}
        </div>
      </div>
      {library && (
        <div className="pb-image__library">
          {library.length > 0 ? (
            library.map((file) => (
              <button
                aria-label={t('chooseFile', { file })}
                disabled={disabled}
                key={file}
                onClick={() => void choose(file)}
                type="button"
              >
                <img alt="" loading="lazy" src={mediaUrl(`${publicPath}/${file}`)} />
              </button>
            ))
          ) : (
            <p>{t('noImages')}</p>
          )}
        </div>
      )}
      {value && (
        <TextInput
          label={t('altText')}
          onChange={(event: React.ChangeEvent<HTMLInputElement>) =>
            setValue({ ...value, alt: event.target.value })
          }
          path={`${path}.alt`}
          readOnly={locked}
          value={value.alt}
        />
      )}
    </div>
  )
}
