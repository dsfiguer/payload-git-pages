import { Link } from '@payloadcms/ui'
import { notFound } from 'next/navigation.js'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { accessArgs, canAccess } from '../access.js'
import { documentsOf } from '../pages/deps.js'
import { listDocuments, type PageListItem } from '../pages/queries.js'
import { type AdminUrls, createAdminUrls } from '../shared/routes.js'
import { type GitPagesT, STATUS_KEYS } from '../translations.js'
import type { DocumentKind } from '../types.js'
import { groupLabelFor } from './groupLabel.js'
import { AdminShell, noticeOrThrow, type ShellContext } from './shell.js'

// Server time zone; a client component would show the viewer's, as the editor does.
const formatWhen = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

const ItemsTable = ({
  heading,
  items,
  t,
  urls,
}: {
  /** The first column's heading. */
  heading: string
  items: PageListItem[]
  t: GitPagesT
  urls: AdminUrls
}) => (
  <table>
    <thead>
      <tr>
        <th>{heading}</th>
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
)

const Content = async ({
  context: { deps, runtime, t },
  props,
}: {
  context: ShellContext
  props: AdminViewServerProps
}) => {
  const { options } = runtime
  const { req } = props.initPageResult
  // Not tied to a page or global: one kind that `access` allows is enough.
  const listAllowed = await Promise.all(
    (['page', 'global'] as const).map((kind) =>
      canAccess(options, { ...accessArgs('read', null, req), kind }),
    ),
  )
  if (!listAllowed.includes(true)) {
    notFound()
  }
  const documents = documentsOf(options)
  const allowed = await Promise.all(
    documents.map((page) => canAccess(options, accessArgs('read', page, req))),
  )
  const readable = documents.filter((_, index) => allowed[index])
  const listKind = (kind: DocumentKind): Promise<PageListItem[]> =>
    listDocuments(
      deps,
      kind,
      readable.filter((page) => page.kind === kind),
    )
  let pages: PageListItem[]
  let globals: PageListItem[]
  try {
    ;[pages, globals] = await Promise.all([listKind('page'), listKind('global')])
  } catch (error) {
    return noticeOrThrow(error, t)
  }
  const unpublished = [...pages, ...globals].filter(({ status }) => status !== 'published').length
  const urls = createAdminUrls(req.payload.config.routes.admin)
  return (
    <>
      <h1>{groupLabelFor(options.admin.groupLabel, req.i18n.language)}</h1>
      <p>
        {unpublished === 0
          ? t('everythingPublished')
          : t('pagesUnpublished', { count: unpublished })}
      </p>
      <ItemsTable heading={t('page')} items={pages} t={t} urls={urls} />
      {globals.length > 0 && (
        <>
          <h2>{t('siteWide')}</h2>
          <ItemsTable heading={t('name')} items={globals} t={t} urls={urls} />
        </>
      )}
    </>
  )
}

export const ListView = (props: AdminViewServerProps): React.JSX.Element => (
  <AdminShell props={props}>{(context) => <Content context={context} props={props} />}</AdminShell>
)
