'use client'

import { Link, useConfig, useTranslation } from '@payloadcms/ui'
import { usePathname } from 'next/navigation.js'
import React from 'react'

import { createAdminUrls } from '../shared/routes.js'
import { navTextFor } from './navText.js'

/**
 * The sidebar link to the page list.
 */
export function NavLinks({
  label,
}: {
  label: string | Record<string, string>
}): React.JSX.Element {
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const pathname = usePathname()
  const href = createAdminUrls(config.routes.admin).list()
  // The list and every editor page under it: the link is current on all of them.
  const isActive = pathname.startsWith(href) && ['/', undefined].includes(pathname[href.length])
  const content = (
    <>
      {isActive && <div className="nav__link-indicator" />}
      <span className="nav__link-label">{navTextFor(label, i18n.language)}</span>
    </>
  )
  return pathname === href ? (
    <div className="nav__link" id="nav-git-pages">
      {content}
    </div>
  ) : (
    <Link className="nav__link" href={href} id="nav-git-pages" prefetch={false}>
      {content}
    </Link>
  )
}
