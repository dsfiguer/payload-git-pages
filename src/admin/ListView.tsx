import { Link, Pill, SetStepNav } from '@payloadcms/ui'
import { notFound } from 'next/navigation.js'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { accessArgs, canAccess } from '../access.js'
import { documentsOf } from '../pages/deps.js'
import { listDocuments, type PageListItem } from '../pages/queries.js'
import { type AdminUrls, createAdminUrls } from '../shared/routes.js'
import type { PageStatus } from '../shared/status.js'
import { type GitPagesT, STATUS_KEYS } from '../translations.js'
import type { DocumentKind } from '../types.js'
import { WhenText } from './editorText.js'
import { GitHubNotice } from './GitHubNotice.js'
import { navTextFor } from './navText.js'
import { AdminShell, noticeOrThrow, type ShellContext } from './shell.js'

import './list.css'

type PillStyle = NonNullable<React.ComponentProps<typeof Pill>['pillStyle']>

const STATUS_PILL_STYLES: Record<PageStatus, PillStyle> = {
  draft: 'light-gray',
  'needs-review': 'error',
  'not-committed': 'warning',
  published: 'success',
  scheduled: 'warning',
  unreadable: 'error',
}

/** Payload's own list table markup (`.table`), so its row, cell and heading styles apply. */
const ItemsTable = ({
  heading,
  items,
  kind,
  t,
  urls,
}: {
  /** The first column's heading. */
  heading: string
  items: PageListItem[]
  /** Keeps the heading ids unique across the page's two tables. */
  kind: DocumentKind
  t: GitPagesT
  urls: AdminUrls
}) => (
  <div className="table-wrap">
    <div className="table">
      <table cellPadding="0" cellSpacing="0">
        <thead>
          <tr>
            <th id={`heading-${kind}-label`}>{heading}</th>
            <th id={`heading-${kind}-slug`}>{t('slug')}</th>
            <th id={`heading-${kind}-status`}>{t('status')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ label, publishAt, slug, status }, index) => (
            <tr className={`row-${index + 1}`} key={slug}>
              <td className="cell-label">
                <Link href={urls.editor(slug)}>{label}</Link>
              </td>
              <td className="cell-slug">{slug}</td>
              <td className="cell-status">
                <Pill pillStyle={STATUS_PILL_STYLES[status]} size="small">
                  {t(STATUS_KEYS[status])}
                  {status === 'scheduled' && publishAt && (
                    <>
                      {' · '}
                      <WhenText date={publishAt} />
                    </>
                  )}
                </Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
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
  const githubProblem = deps.githubProblem()
  const unpublished = [...pages, ...globals].filter(({ status }) => status !== 'published').length
  const urls = createAdminUrls(req.payload.config.routes.admin)
  const title = navTextFor(options.admin.label, req.i18n.language)
  return (
    <div className="collection-list git-pages-list">
      <SetStepNav nav={[{ label: title }]} />
      <div className="collection-list__wrap">
        <header className="list-header">
          <div className="list-header__content">
            <div className="list-header__title-and-actions">
              <h1 className="list-header__title">{title}</h1>
            </div>
          </div>
          {/* The server's copy cannot tell what is unpublished on GitHub now. */}
          {!githubProblem && (
            <div className="list-header__after-header-content">
              <p className="collection-list__sub-header">
                {unpublished === 0
                  ? t('everythingPublished')
                  : t('pagesUnpublished', { count: unpublished })}
              </p>
            </div>
          )}
        </header>
        {githubProblem && <GitHubNotice problem={githubProblem} />}
        <div className="collection-list__tables">
          <ItemsTable heading={t('page')} items={pages} kind="page" t={t} urls={urls} />
          {globals.length > 0 && (
            <section className="git-pages-list__section">
              <h2 className="git-pages-list__section-title">{t('components')}</h2>
              <ItemsTable heading={t('name')} items={globals} kind="global" t={t} urls={urls} />
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

export const ListView = (props: AdminViewServerProps): React.JSX.Element => (
  <AdminShell props={props}>{(context) => <Content context={context} props={props} />}</AdminShell>
)
