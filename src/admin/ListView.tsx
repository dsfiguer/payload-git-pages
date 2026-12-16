import { Link } from '@payloadcms/ui'
import { notFound } from 'next/navigation.js'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { canAccess } from '../access.js'
import { listPages } from '../pages/queries.js'
import { createAdminUrls } from '../shared/routes.js'
import { STATUS_KEYS } from '../translations.js'
import { groupLabelFor } from './groupLabel.js'
import { AdminShell, noticeOrThrow, type ShellContext } from './shell.js'

// Server time zone; a client component would show the viewer's, as the editor does.
const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const Content = async ({
  context: { deps, runtime, t },
  props,
}: {
  context: ShellContext
  props: AdminViewServerProps
}) => {
  const { options } = runtime
  const { req } = props.initPageResult
  if (!(await canAccess(options, { action: 'read', page: null, req }))) {
    notFound()
  }
  const allowed = await Promise.all(
    options.pages.map((page) => canAccess(options, { action: 'read', page, req })),
  )
  const readable = options.pages.filter((_, index) => allowed[index])
  let items: Awaited<ReturnType<typeof listPages>>
  try {
    items = await listPages(deps, readable)
  } catch (error) {
    return noticeOrThrow(error, t)
  }
  const unpublished = items.filter(({ status }) => status !== 'published').length
  const urls = createAdminUrls(req.payload.config.routes.admin)
  return (
    <>
      <h1>{groupLabelFor(options.admin.groupLabel, req.i18n.language)}</h1>
      <p>
        {unpublished === 0
          ? t('everythingPublished')
          : t('pagesUnpublished', { count: unpublished })}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t('page')}</th>
            <th>{t('slug')}</th>
            <th>{t('status')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ label, publishAt, slug, status }) => (
            <tr key={slug}>
              <td>
                <Link href={urls.editor(slug)}>{label}</Link>
              </td>
              <td>{slug}</td>
              <td>
                {t(STATUS_KEYS[status])}
                {status === 'scheduled' && publishAt && ` · ${formatWhen(publishAt)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

export const ListView = (props: AdminViewServerProps): React.JSX.Element => (
  <AdminShell props={props}>{(context) => <Content context={context} props={props} />}</AdminShell>
)
