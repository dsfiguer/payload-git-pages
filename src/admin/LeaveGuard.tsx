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

/** A press of the browser's Back or Forward button held back: the history entry it leads to. */
type HeldTraversal = { entryKey: string }

/** How long after the viewer agrees to leave that `beforeunload` stays quiet. */
const LEAVING_MS = 1000

/** Whether `href` is the current URL, whatever its anchor. */
const isSamePage = (href: string): boolean => {
  const { pathname, search } = new URL(href)
  return pathname === window.location.pathname && search === window.location.search
}

/**
 * Where a click would take the admin away from the page: another admin page, or another locale
 * (client-side navigations never fire `beforeunload`). Null for clicks that stay: the same
 * page or an anchor on it, new tabs, downloads, links in a text being edited, and other origins
 * (`beforeunload` asks there).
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
    anchor.isContentEditable ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey
  ) {
    return null
  }
  const ignored = new URL(anchor.href).origin !== window.location.origin || isSamePage(anchor.href)
  return ignored ? null : { href: anchor.href }
}

/** Asks before leaving with unsaved changes, in Payload's confirmation modal. */
export function LeaveGuard({
  active,
  onLeave,
}: {
  active: boolean
  /** Called when the viewer agrees to leave, before the next page loads. */
  onLeave: () => void
}): React.JSX.Element {
  const t = useT()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { openModal } = useModal()
  const [held, setHeld] = useState<HeldClick | HeldTraversal | null>(null)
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
    // Back and Forward. `popstate` is too late: Next's router hears it first. A move to another
    // document cannot be cancelled here; `beforeunload` asks then. Browsers let a page cancel one
    // Back press per click or key press, so pressing Back again at the question leaves.
    const onNavigate = (event: NavigateEvent): void => {
      if (
        event.navigationType === 'traverse' &&
        event.cancelable &&
        !isLeaving() &&
        !isSamePage(event.destination.url)
      ) {
        event.preventDefault()
        setHeld({ entryKey: event.destination.key })
        openModal(LEAVE_MODAL)
      }
    }
    // Missing in browsers older than the Navigation API: Back and Forward do not ask there.
    const navigation = 'navigation' in window ? window.navigation : null
    window.addEventListener('beforeunload', warn)
    navigation?.addEventListener('navigate', onNavigate)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', warn)
      navigation?.removeEventListener('navigate', onNavigate)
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
    onLeave()
    if ('entryKey' in held) {
      window.navigation.traverseTo(held.entryKey)
    } else if (held.element.isConnected) {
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
