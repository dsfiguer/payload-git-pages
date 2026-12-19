import { SetStepNav } from '@payloadcms/ui'
import { notFound } from 'next/navigation.js'
import type { AdminViewServerProps, PayloadRequest } from 'payload'
import React from 'react'

import { accessArgs, canAccess } from '../access.js'
import { isCommitSha } from '../endpoints/parse.js'
import { findDocument } from '../pages/deps.js'
import { getVersion, listVersions, loadPage } from '../pages/queries.js'
import { buildPageFormState } from '../payload/formState.js'
import { flattenDocument } from '../shared/content.js'
import { createAdminUrls } from '../shared/routes.js'
import type { SiteDocument } from '../types.js'
import { groupLabelFor } from './groupLabel.js'
import { PageEditor, type PageEditorProps } from './PageEditor.js'
import { sectionMetas } from './sectionMetas.js'
import { AdminShell, noticeOrThrow, type ShellContext } from './shell.js'

type LoadedProps = Omit<PageEditorProps, 'canEdit' | 'canPublish'>

/** What the editor shows: the page's state (or the version being restored), and its first form state. */
const loadEditorProps = async ({
  deps,
  locale,
  page,
  props,
  req,
}: {
  deps: ShellContext['deps']
  locale: null | string
  page: SiteDocument
  props: AdminViewServerProps
  req: PayloadRequest
}): Promise<LoadedProps> => {
  const { localization, options } = deps
  const loaded = await loadPage(deps, page)
  // `?version=<commit>`: Restore loaded that version into the form, unsaved.
  const versionId = props.searchParams?.version
  const [restored, listing] = isCommitSha(versionId)
    ? await Promise.all([getVersion(deps, page, versionId), listVersions(deps, page)])
    : [null, null]
  const restoredFrom =
    restored && isCommitSha(versionId)
      ? { date: listing?.versions.find(({ id }) => id === versionId)?.date ?? null, id: versionId }
      : null
  const state = restored ? { ...loaded, content: restored.content } : loaded
  // This locale's values without fallback, as Payload's own edit view shows them.
  const data = flattenDocument(
    page,
    options.sections,
    state.content,
    localization && locale
      ? { locale, localization: { ...localization, fallback: false } }
      : undefined,
    state.themeEnabled ? { defaultValue: state.themeDefault } : null,
  )
  const previewSlug = page.kind === 'global' ? (page.previewPage ?? page.slug) : page.slug
  return {
    breakpoints: options.preview.breakpoints,
    gitHosted: options.github !== null,
    initialData: data,
    initialState: await buildPageFormState({ data, pageSlug: page.slug, req }),
    locale,
    mediaPublicPath: options.media.publicPath,
    page,
    draftUrl: options.preview.draftUrl?.({ locale, slug: previewSlug }) ?? null,
    previewUrl: options.preview.url?.({ locale, slug: previewSlug }) ?? null,
    restoredFrom,
    scheduleEnabled: options.schedule !== null,
    sections: sectionMetas(options.sections),
    state,
  }
}

const Editor = async ({
  context: { deps, runtime, t },
  props,
  slug,
}: {
  context: ShellContext
  props: AdminViewServerProps
  slug: string | undefined
}) => {
  const { options } = runtime
  const { initPageResult } = props
  const { req } = initPageResult
  const page = findDocument(options, slug)
  if (!page) {
    notFound()
  }
  const [canRead, canEdit, canPublish] = await Promise.all([
    canAccess(options, accessArgs('read', page, req)),
    canAccess(options, accessArgs('edit', page, req)),
    canAccess(options, accessArgs('publish', page, req)),
  ])
  if (!canRead) {
    notFound()
  }
  const { localization } = req.payload.config
  const locale = localization ? (initPageResult.locale?.code ?? localization.defaultLocale) : null
  if (locale) {
    // `req.locale` is typed to the host's generated locales, which the plugin cannot name.
    Object.assign(req, { locale })
  }
  let editorProps: Awaited<ReturnType<typeof loadEditorProps>>
  try {
    editorProps = await loadEditorProps({ deps, locale, page, props, req })
  } catch (error) {
    return noticeOrThrow(error, t)
  }
  const listLabel = groupLabelFor(options.admin.groupLabel, req.i18n.language)
  return (
    <>
      <SetStepNav
        nav={[
          { label: listLabel, url: createAdminUrls(req.payload.config.routes.admin).list() },
          { label: page.label },
        ]}
      />
      <PageEditor
        {...editorProps}
        canEdit={canEdit}
        canPublish={canPublish}
        key={`${page.slug}:${locale ?? ''}`}
      />
    </>
  )
}

export const EditView = (props: AdminViewServerProps): React.JSX.Element => {
  // Route is /site-pages/:slug, so the slug is the second URL segment.
  const segments = props.params?.segments
  const slug = Array.isArray(segments) ? segments[1] : undefined
  return (
    <AdminShell props={props}>
      {(context) => <Editor context={context} props={props} slug={slug} />}
    </AdminShell>
  )
}
