'use client'

import { ConfirmationModal, useModal } from '@payloadcms/ui'
import { usePathname, useRouter, useSearchParams } from 'next/navigation.js'
import React, { useEffect, useState } from 'react'

import { useT } from './editorText.js'
import { localeOfClick } from './payloadAdapter.js'

const LEAVE_MODAL = 'git-pages-leave'

type Destination = { href: string } | { locale: string }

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
  return ignored ? null : { href: `${url.pathname}${url.search}${url.hash}` }
}

/** Asks before leaving with unsaved changes, in Payload's confirmation modal. */
export function LeaveGuard({ active }: { active: boolean }): React.JSX.Element {
  const t = useT()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { openModal } = useModal()
  const [destination, setDestination] = useState<Destination | null>(null)

  useEffect(() => {
    if (!active) {
      return undefined
    }
    const warn = (event: BeforeUnloadEvent): void => event.preventDefault()
    const onClick = (event: MouseEvent): void => {
      const found = destinationOf(event)
      if (found) {
        event.preventDefault()
        event.stopPropagation()
        setDestination(found)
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

  const leave = (): void => {
    if (destination && 'href' in destination) {
      router.push(destination.href)
    } else if (destination) {
      const params = new URLSearchParams(searchParams?.toString())
      params.set('locale', destination.locale)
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
