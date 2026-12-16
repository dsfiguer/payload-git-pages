'use client'

import { Link, useConfig, useTranslation } from '@payloadcms/ui'
import { usePathname } from 'next/navigation.js'
import React from 'react'

import { createAdminUrls } from '../shared/routes.js'
import { groupLabelFor } from './groupLabel.js'

/**
 * The sidebar's one link, to the page list. Props come from the `afterNavLinks` clientProps set
 * in src/index.ts (serializable only). Registered when the plugin is disabled too; it then shows
 * nothing.
 */
export function NavLinks({
  disabled,
  label,
}: {
  disabled: boolean
  label: string | Record<string, string>
}): React.JSX.Element | null {
  const { config } = useConfig()
  const { i18n } = useTranslation()
  const pathname = usePathname()
  if (disabled) {
    return null
  }
  const href = createAdminUrls(config.routes.admin).list()
  // The list and every editor page under it: the link is current on all of them.
  const isActive = pathname.startsWith(href) && ['/', undefined].includes(pathname[href.length])
  const content = (
    <>
      {isActive && <div className="nav__link-indicator" />}
      <span className="nav__link-label">{groupLabelFor(label, i18n.language)}</span>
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
