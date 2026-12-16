import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { loadDraft } from '@dsfiguer/payload-git-pages/server'
import { getGlobal, getPage, seoMetadata } from '@dsfiguer/payload-git-pages/site'
import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers.js'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import {
  contentDir,
  globalsDir,
  header,
  pages,
  sections,
  siteRoot,
  theme,
} from '../../../gitPages.js'
import { Sections } from '../Sections.js'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ slug?: string[] }>
  searchParams: Promise<{ draft?: string | string[]; locale?: string | string[] }>
}

const readJson = async (file: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

// `?locale=` picks the language; real sites usually route by path (`/es/...`) instead.
// `?draft=1` shows the saved drafts of the page and the header, but only to a logged-in admin.
const load = cache(async (slug: string, requestedLocale: string | undefined, draft: boolean) => {
  const payloadConfig = await config
  const { localization } = payloadConfig
  const page = pages.find((candidate) => candidate.slug === slug)
  if (!page) {
    notFound()
  }
  const locale = localization ? (requestedLocale ?? localization.defaultLocale) : undefined
  if (localization && locale && !localization.localeCodes.includes(locale)) {
    notFound()
  }
  // Read per request: the files change while the server runs, and a static import would bundle
  // the content of the day the server started.
  const liveRaw = await readJson(path.join(siteRoot, contentDir, `${page.slug}.json`))
  const liveHeader = await readJson(path.join(siteRoot, globalsDir, `${header.slug}.json`))
  let raw = liveRaw
  let rawHeader = liveHeader
  let draftShown = false
  if (draft) {
    const payload = await getPayload({ config })
    const requestHeaders = await headers()
    const [pageDraft, headerDraft] = await Promise.all([
      loadDraft({ headers: requestHeaders, payload, slug: page.slug }),
      loadDraft({ headers: requestHeaders, payload, slug: header.slug }),
    ])
    raw = pageDraft ?? liveRaw
    rawHeader = headerDraft ?? liveHeader
    draftShown = pageDraft != null || headerDraft != null
  }
  const localeOptions = localization && locale ? { locale, localization } : {}
  return {
    content: getPage(page, sections, raw, { ...localeOptions, theme }),
    draft,
    draftShown,
    headerContent: getGlobal(header, sections, rawHeader, localeOptions),
    locale,
    locales: localization ? localization.localeCodes : [],
    page,
    slug,
  }
})

const parseProps = async ({ params, searchParams }: Props) => {
  const { draft, locale } = await searchParams
  return [
    (await params).slug?.join('/') ?? 'home',
    typeof locale === 'string' ? locale : undefined,
    draft === '1',
  ] as const
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { content } = await load(...(await parseProps(props)))
  return seoMetadata(content.seo)
}

export default async function Page(props: Props) {
  const { content, draft, draftShown, headerContent, locale, locales, page, slug } = await load(
    ...(await parseProps(props)),
  )
  return (
    <>
      {draftShown && (
        <output
          style={{
            background: '#fef3c7',
            color: '#92400e',
            padding: '8px 16px',
            display: 'block',
            fontSize: 14,
          }}
        >
          Draft preview: showing saved changes that are not published.
        </output>
      )}
      {locales.length > 0 && (
        <nav style={{ display: 'flex', gap: 8, padding: '0 16px' }}>
          {locales.map((code) => (
            <a
              aria-current={code === locale ? 'true' : undefined}
              href={`/${slug === 'home' ? '' : slug}?locale=${code}${draft ? '&draft=1' : ''}`}
              key={code}
            >
              {code}
            </a>
          ))}
        </nav>
      )}
      <Sections header={headerContent} initial={content} sections={page.sections} />
    </>
  )
}
