'use client'

import { ConfirmationModal, useModal } from '@payloadcms/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js'
import React, { useEffect, useRef, useState } from 'react'

import { useT } from './editorText.js'
import { localeOfClick } from './payloadAdapter.js'

const LEAVE_MODAL = 'git-pages-leave'

type Destination = { href: string } | { locale: string }

/** A click held back: where it leads, and the element to click again once the viewer agrees. */
type HeldClick = { destination: Destination; element: Element }

/** How long after the viewer agrees to leave that `beforeunload` stays quiet. */
const LEAVING_MS = 1000

/**
 * Where a click would take the admin away from the page: another admin page, or another locale
 * (client-side navigations never fire `beforeunload`). Null for clicks that stay: the same
 * page or an anchor on it, new tabs, downloads, and other origins (`beforeunload` asks there).
 */
const destinationOf = (event: MouseEvent): Destination | null => {
  const target = event.target instanceof Element ? event.target : null
  const locale = localeOfClick(target)
  if (locale) {
    return { locale }
  }
  const anchor = target?.closest('a[href]')
  if (
    !(anchor instanceof HTMLAnchorElement) ||
    anchor.target === '_blank' ||
    anchor.hasAttribute('download') ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  ) {
    return null
  }
  const url = new URL(anchor.href)
  const ignored =
    url.origin !== window.location.origin ||
    (url.pathname === window.location.pathname && url.search === window.location.search)
  return ignored ? null : { href: anchor.href }
}

/** Asks before leaving with unsaved changes, in Payload's confirmation modal. */
export function LeaveGuard({ active }: { active: boolean }): React.JSX.Element {
  const t = useT()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { openModal } = useModal()
  const [held, setHeld] = useState<HeldClick | null>(null)
  const leavingUntil = useRef(0)

  useEffect(() => {
    if (!active) {
      return undefined
    }
    const isLeaving = (): boolean => Date.now() < leavingUntil.current
    const warn = (event: BeforeUnloadEvent): void => {
      if (!isLeaving()) {
        event.preventDefault()
      }
    }
    const onClick = (event: MouseEvent): void => {
      const destination = isLeaving() ? null : destinationOf(event)
      if (destination && event.target instanceof Element) {
        event.preventDefault()
        event.stopPropagation()
        setHeld({ destination, element: event.target })
        openModal(LEAVE_MODAL)
      }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', onClick, true)
    }
  }, [active, openModal])

  // Click the same element again with the guard off, so Next's router (base path) and
  // Payload's locale switcher handle it as they would have.
  const leave = (): void => {
    if (!held) {
      return
    }
    leavingUntil.current = Date.now() + LEAVING_MS
    if (held.element.isConnected) {
      held.element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    } else if ('href' in held.destination) {
      window.location.assign(held.destination.href)
    } else {
      const params = new URLSearchParams(searchParams?.toString())
      params.set('locale', held.destination.locale)
      router.push(`${pathname}?${params.toString()}`)
    }
  }

  return (
    <ConfirmationModal
      body={t('leave')}
      cancelLabel={t('stay')}
      confirmLabel={t('leaveConfirm')}
      heading={t('leaveHeading')}
      modalSlug={LEAVE_MODAL}
      onConfirm={leave}
    />
  )
}
