'use client'

/* oxlint-disable next/no-img-element -- the images come from the plugin's media route, not a path next/image can optimize */

import {
  Button,
  FieldError,
  FieldLabel,
  TextInput,
  useDrawerSlug,
  useField,
  useForm,
  useModal,
} from '@payloadcms/ui'
import type { JSONFieldClientProps } from 'payload'
import React, { use, useRef, useState } from 'react'

import { NOT_AN_IMAGE_MESSAGE, toImageValue } from '../shared/images.js'
import { isEmptyValue } from '../shared/objects.js'
import type { ImageValue } from '../types.js'
import { request, useApiUrls } from './api.js'
import { useT } from './editorText.js'
import { useMediaUrl } from './media.js'
import { MediaDrawer } from './MediaDrawer.js'
import { BeginUploadContext } from './pendingUploads.js'
import { addressOf, pathOf } from './rowPath.js'

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif'

/** How far an arrow key moves the focal point, in percent; with Shift, `FOCAL_LEAP`. */
const FOCAL_STEP = 1
const FOCAL_LEAP = 10

const ARROW_DIRECTIONS: Partial<Record<string, readonly [x: number, y: number]>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
}

const clampPercent = (percent: number): number => Math.min(100, Math.max(0, percent))

const percentOf = (fraction: number): number => clampPercent(Math.round(fraction * 100))

type StoreImage = (next: Pick<ImageValue, 'height' | 'src' | 'width'>) => void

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
    value: stored,
  } = useField<ImageValue | null>({
    potentiallyStalePath: path,
  })
  // A file written by hand may hold a value without an image.
  const storedImage = toImageValue(stored)
  const value = storedImage?.src ? storedImage : null
  const unusable = value === null && !isEmptyValue(stored)
  const { dispatchFields, getFields, setModified } = useForm()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string>()
  // Announced once the viewer has moved it, not on load.
  const [focalMoved, setFocalMoved] = useState(false)
  const beginUpload = use(BeginUploadContext)
  const drawerSlug = useDrawerSlug('git-pages-media')
  const { closeModal, openModal } = useModal()
  // The form locks its fields while an action runs.
  const locked = Boolean(readOnly) || formDisabled
  const disabled = busy || locked

  /**
   * Returns how to store an image that takes a while to arrive. Payload mounts a moved row's
   * fields anew at their new path, so the field is looked up again then; with its row gone, or
   * the form replaced, the image is dropped.
   */
  const storeLater = (isWanted: () => boolean): StoreImage => {
    const address = addressOf(getFields(), path)
    return (next) => {
      const currentPath = pathOf(getFields(), address)
      if (currentPath === null || !isWanted()) {
        return
      }
      const image: ImageValue = { alt: '', focalX: null, focalY: null, ...next }
      setModified(true)
      dispatchFields({ type: 'UPDATE', path: currentPath, value: image })
    }
  }

  const run = async (action: (store: StoreImage) => Promise<void>): Promise<void> => {
    setBusy(true)
    setFailure(undefined)
    const pending = beginUpload()
    try {
      await action(storeLater(pending.isWanted))
    } catch {
      setFailure(t('uploadFailed'))
    } finally {
      pending.done()
      setBusy(false)
    }
  }

  const upload = (file: File): Promise<void> =>
    run(async (store) => {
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
      store({ height: height ?? null, src, width: width ?? null })
    })

  const choose = (file: string): Promise<void> => {
    closeModal(drawerSlug)
    return run(async (store) => {
      const src = `${publicPath}/${file}`
      store({ ...(await sizeOf(mediaUrl(src))), src })
    })
  }

  const setFocalPoint = (event: React.MouseEvent<HTMLButtonElement>): void => {
    // Enter and Space click without a position.
    if (!value || locked || event.detail === 0) {
      return
    }
    const box = event.currentTarget.getBoundingClientRect()
    setFocalMoved(true)
    setValue({
      ...value,
      focalX: percentOf((event.clientX - box.left) / box.width),
      focalY: percentOf((event.clientY - box.top) / box.height),
    })
  }

  const moveFocalPoint = (event: React.KeyboardEvent<HTMLButtonElement>): void => {
    const direction = ARROW_DIRECTIONS[event.key]
    if (!value || locked || !direction || event.altKey || event.ctrlKey || event.metaKey) {
      return
    }
    event.preventDefault()
    const step = event.shiftKey ? FOCAL_LEAP : FOCAL_STEP
    setFocalMoved(true)
    setValue({
      ...value,
      focalX: clampPercent((value.focalX ?? 50) + direction[0] * step),
      focalY: clampPercent((value.focalY ?? 50) + direction[1] * step),
    })
  }

  return (
    <div
      className={['field-type', 'image', showError && 'error'].filter(Boolean).join(' ')}
      id={`field-${path.replace(/\./g, '__')}`}
    >
      <FieldLabel label={field.label} path={path} required={field.required} />
      <FieldError
        message={failure ?? (unusable ? NOT_AN_IMAGE_MESSAGE : errorMessage)}
        path={path}
        showError={Boolean(failure) || unusable || showError}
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
              onKeyDown={moveFocalPoint}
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
            <output className="pb-visually-hidden">
              {focalMoved &&
                value.focalX != null &&
                value.focalY != null &&
                t('focalPosition', { x: value.focalX, y: value.focalY })}
            </output>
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
          {!value && <span className="pb-image__or">{t('or')}</span>}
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
            // Stays focusable while an image is being sized, so the drawer can return focus to it.
            disabled={locked}
            onClick={() => {
              if (!busy) {
                openModal(drawerSlug)
              }
            }}
            size="small"
          >
            {t('chooseFromMedia')}
          </Button>
          {(value || unusable) && (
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
      <MediaDrawer
        onChoose={(file) => void choose(file)}
        publicPath={publicPath}
        slug={drawerSlug}
      />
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
