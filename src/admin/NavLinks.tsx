'use client'

import { Link, NavGroup, useConfig, useTranslation } from '@payloadcms/ui'
import React from 'react'

import { createAdminUrls } from '../shared/routes.js'
import { groupLabelFor } from './groupLabel.js'

/**
 * The sidebar group. Props come from the `afterNavLinks` clientProps set in src/index.ts
 * (serializable only). Registered when the plugin is disabled too; it then shows nothing.
 */
export function NavLinks({
  disabled,
  label,
  pages,
}: {
  disabled: boolean
  label: string | Record<string, string>
  pages: { label: string; slug: string }[]
}): React.JSX.Element | null {
  const { config } = useConfig()
  const { i18n } = useTranslation()
  if (disabled) {
    return null
  }
  const urls = createAdminUrls(config.routes.admin)
  return (
    <NavGroup label={groupLabelFor(label, i18n.language)}>
      {pages.map((page) => (
        <Link className="nav__link" href={urls.editor(page.slug)} key={page.slug}>
          <span className="nav__link-label">{page.label}</span>
        </Link>
      ))}
    </NavGroup>
  )
}
