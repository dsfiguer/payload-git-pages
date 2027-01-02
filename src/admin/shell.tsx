import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation.js'
import type { AdminViewServerProps } from 'payload'
import { formatAdminURL } from 'payload/shared'
import React from 'react'

import { isGitPagesError } from '../errors.js'
import { createPageDeps, type PageDeps } from '../pages/deps.js'
import { getRuntime, type Runtime } from '../runtime.js'
import { gitPagesT } from '../translations.js'

import './shell.css'

/**
 * What both views have: the plugin's runtime and the language-aware `t` for its namespace. Views
 * render inside `AdminShell`, so the login redirect runs before anything reads a store.
 */
export type ShellContext = {
  deps: PageDeps
  runtime: Runtime
  t: ReturnType<typeof gitPagesT>
}

/** Shared chrome of both views: login redirect, Payload's default template, then the view. */
export const AdminShell = ({
  children,
  props,
}: {
  children: (context: ShellContext) => React.ReactNode
  props: AdminViewServerProps
}): React.JSX.Element => {
  const { initPageResult, params, searchParams } = props
  const { req } = initPageResult
  const { i18n, payload, user } = req
  if (!user) {
    redirect(formatAdminURL({ adminRoute: payload.config.routes.admin, path: '/login' }))
  }
  const runtime = getRuntime(payload.config)
  const t = gitPagesT(i18n.t)
  return (
    <DefaultTemplate
      i18n={i18n}
      locale={initPageResult.locale}
      params={params}
      payload={payload}
      permissions={initPageResult.permissions}
      searchParams={searchParams}
      user={user}
      visibleEntities={initPageResult.visibleEntities}
    >
      <Gutter className="git-pages-view">
        {runtime.options.disabled ? (
          <p>{t('disabled')}</p>
        ) : (
          children({
            deps: createPageDeps(runtime, payload, { reading: true, validationRequest: req }),
            runtime,
            t,
          })
        )}
      </Gutter>
    </DefaultTemplate>
  )
}

/** A storage or GitHub failure as a notice in the view; other errors are left to Next. */
export const noticeOrThrow = (error: unknown, t: ShellContext['t']): React.ReactNode => {
  if (isGitPagesError(error)) {
    return <p>{t(error.i18nKey, error.params)}</p>
  }
  throw error
}
