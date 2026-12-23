'use client'

import { ChevronIcon, ExternalLinkIcon, Popup, PopupList } from '@payloadcms/ui'
import React, { type RefObject, useEffect, useRef, useState } from 'react'

import type { PreviewBreakpoint } from '../types.js'
import { useHydrated, useT } from './editorText.js'
import { frameSize, type Zoom, ZOOMS } from './frameSize.js'

type MenuItem = { active: boolean; label: string; select: () => void }

function ToolbarMenu({ items, label }: { items: MenuItem[]; label: string }) {
  return (
    <Popup
      button={
        <span className="pb-toolbar-menu">
          {label}
          <ChevronIcon />
        </span>
      }
      buttonType="custom"
      horizontalAlign="center"
      render={({ close }) => (
        <PopupList.ButtonGroup>
          {items.map((item) => (
            <PopupList.Button
              active={item.active}
              key={item.label}
              onClick={() => {
                item.select()
                close()
              }}
            >
              {item.label}
            </PopupList.Button>
          ))}
        </PopupList.ButtonGroup>
      )}
      size="fit-content"
    />
  )
}

/** The preview iframe with its toolbar: device, size, zoom and open in a new window. */
export function PreviewPane({
  breakpoints,
  concealed = false,
  draftUrl,
  frame,
  frameKey,
  onFrameLoad,
  url,
}: {
  breakpoints: PreviewBreakpoint[]
  /** Off screen: the preview is switched off, but the site in the frame still has to answer. */
  concealed?: boolean
  /** What the new-window button opens: the saved draft. Without it, the button is left out. */
  draftUrl: null | string
  frame: RefObject<HTMLIFrameElement | null>
  /** A new key loads the page again. */
  frameKey?: number
  onFrameLoad?: () => void
  url: string
}): React.JSX.Element {
  const t = useT()
  // Added after hydration only, so its `load` event and messages are never missed.
  const hydrated = useHydrated()
  const zoomLabel = (zoom: Zoom): string => (zoom === 'fit' ? t('fit') : `${zoom * 100}%`)
  // null: Responsive (fills the pane). Typing a size makes a 'Custom' device.
  const [device, setDevice] = useState<null | PreviewBreakpoint>(null)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const areaRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState<{ height: number; width: number } | null>(null)
  useEffect(() => {
    const element = areaRef.current
    if (!element) {
      return undefined
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        const { height, width } = entry.contentRect
        setArea({ height, width })
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const size = area && frameSize(device, zoom, area)

  // Commits on blur/Enter so a half-typed number doesn't resize the frame.
  const sizeInput = (dimension: 'height' | 'width') => {
    const current = size ? Math.round(size[dimension]) : ''
    const commit = (input: HTMLInputElement): void => {
      const typed = Math.round(Number(input.value))
      if (size && typed >= 1 && typed !== current) {
        setDevice({
          height: Math.round(size.height),
          label: t('custom'),
          width: Math.round(size.width),
          [dimension]: typed,
        })
      } else {
        input.value = String(current)
      }
    }
    return (
      <input
        aria-label={t(dimension)}
        className="pb-toolbar-input"
        defaultValue={current}
        key={`${dimension}-${current}`}
        min={1}
        onBlur={(event) => commit(event.currentTarget)}
        onKeyDown={(event) => event.key === 'Enter' && commit(event.currentTarget)}
        type="number"
      />
    )
  }

  return (
    <div className={concealed ? 'pb-preview pb-preview--concealed' : 'pb-preview'}>
      <div className="pb-preview__toolbar">
        <ToolbarMenu
          items={[
            { active: !device, label: t('responsive'), select: () => setDevice(null) },
            ...breakpoints.map((breakpoint) => ({
              active: device?.label === breakpoint.label,
              label: breakpoint.label,
              select: () => setDevice(breakpoint),
            })),
          ]}
          label={device?.label ?? t('responsive')}
        />
        <span className="pb-preview__dims">
          {sizeInput('width')}
          <span aria-hidden>×</span>
          {sizeInput('height')}
        </span>
        <ToolbarMenu
          items={ZOOMS.map((option) => ({
            active: option === zoom,
            label: zoomLabel(option),
            select: () => setZoom(option),
          }))}
          label={zoomLabel(zoom)}
        />
        {/* A new tab shows the saved draft only: there's no editor to feed it. */}
        {draftUrl && (
          <a
            aria-label={t('openNewWindow')}
            className="pb-icon-link"
            href={draftUrl}
            rel="noreferrer"
            target="_blank"
            title={t('openNewWindowTitle')}
          >
            <ExternalLinkIcon />
          </a>
        )}
      </div>
      <div className="pb-preview__area" ref={areaRef}>
        {/* Sized to the scaled iframe so scrollbars and centering match what is visible. */}
        <div
          style={
            size
              ? { height: size.height * size.scale, width: size.width * size.scale }
              : { height: '100%', width: '100%' }
          }
        >
          {hydrated && (
            // oxlint-disable-next-line react/iframe-missing-sandbox -- the developer's own site
            <iframe
              key={frameKey}
              onLoad={onFrameLoad}
              ref={frame}
              src={url}
              style={
                size
                  ? {
                      height: size.height,
                      transform: `scale(${size.scale})`,
                      transformOrigin: '0 0',
                      width: size.width,
                    }
                  : { height: '100%', width: '100%' }
              }
              title={t('livePreview')}
            />
          )}
        </div>
      </div>
    </div>
  )
}
