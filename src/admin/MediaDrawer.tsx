'use client'

/* oxlint-disable next/no-img-element -- the images come from the plugin's media route, not a path next/image can optimize */

import { Drawer } from '@payloadcms/ui'
import React, { useEffect, useState } from 'react'

import { getJson, useApiUrls } from './api.js'
import { useT } from './editorText.js'
import { useMediaUrl } from './media.js'

type Library = { files: string[] } | { failed: true } | null

/** The images in the media folder as a grid, loaded when the drawer opens. */
function MediaGrid({
  onChoose,
  publicPath,
}: {
  onChoose: (file: string) => void
  publicPath: string
}): React.JSX.Element {
  const t = useT()
  const urls = useApiUrls()
  const mediaUrl = useMediaUrl(publicPath)
  const [library, setLibrary] = useState<Library>(null)

  useEffect(() => {
    let current = true
    void getJson<{ files: string[] }>(urls.media())
      .then((result) => (result.ok ? { files: result.data.files } : { failed: true as const }))
      .catch(() => ({ failed: true as const }))
      .then((loaded) => {
        if (current) {
          setLibrary(loaded)
        }
      })
    return () => {
      current = false
    }
  }, [urls])

  if (!library) {
    return <p>{t('loading')}</p>
  }
  if ('failed' in library) {
    return <p role="alert">{t('mediaLoadFailed')}</p>
  }
  if (library.files.length === 0) {
    return <p>{t('noImages')}</p>
  }
  return (
    <ul className="pb-media-grid">
      {library.files.map((file) => (
        <li key={file}>
          <button
            aria-label={t('chooseFile', { file })}
            className="pb-media-grid__item"
            onClick={() => onChoose(file)}
            type="button"
          >
            <span className="pb-media-grid__thumb">
              <img alt="" loading="lazy" src={mediaUrl(`${publicPath}/${file}`)} />
            </span>
            <span className="pb-media-grid__name">{file}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Payload's drawer with the media folder's images: click one to choose it. The drawer's close
 * button, the strip beside it and Escape close it.
 */
export function MediaDrawer({
  onChoose,
  publicPath,
  slug,
}: {
  onChoose: (file: string) => void
  publicPath: string
  slug: string
}): React.JSX.Element {
  const t = useT()
  return (
    <Drawer slug={slug} title={t('chooseFromMedia')}>
      <MediaGrid onChoose={onChoose} publicPath={publicPath} />
    </Drawer>
  )
}
