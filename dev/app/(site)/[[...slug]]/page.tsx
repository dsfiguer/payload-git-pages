import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { getGlobal, getPage, seoMetadata } from '@dsfiguer/payload-git-pages/site'
import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation.js'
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
  searchParams: Promise<{ locale?: string | string[] }>
}

const readJson = async (file: string): Promise<unknown> => {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return undefined
  }
}

// `?locale=` picks the language; real sites usually route by path (`/es/...`) instead.
const load = cache(async (slug: string, requestedLocale: string | undefined) => {
  const { localization } = await config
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
  const raw = await readJson(path.join(siteRoot, contentDir, `${page.slug}.json`))
  const rawHeader = await readJson(path.join(siteRoot, globalsDir, `${header.slug}.json`))
  const localeOptions = localization && locale ? { locale, localization } : {}
  return {
    content: getPage(page, sections, raw, { ...localeOptions, theme }),
    headerContent: getGlobal(header, sections, rawHeader, localeOptions),
    locale,
    locales: localization ? localization.localeCodes : [],
    page,
    slug,
  }
})

const parseProps = async ({ params, searchParams }: Props) => {
  const { locale } = await searchParams
  return [
    (await params).slug?.join('/') ?? 'home',
    typeof locale === 'string' ? locale : undefined,
  ] as const
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { content } = await load(...(await parseProps(props)))
  return seoMetadata(content.seo)
}

export default async function Page(props: Props) {
  const { content, headerContent, locale, locales, page, slug } = await load(
    ...(await parseProps(props)),
  )
  return (
    <>
      {locales.length > 0 && (
        <nav style={{ display: 'flex', gap: 8, padding: '0 16px' }}>
          {locales.map((code) => (
            <a
              aria-current={code === locale ? 'true' : undefined}
              href={`/${slug === 'home' ? '' : slug}?locale=${code}`}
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
