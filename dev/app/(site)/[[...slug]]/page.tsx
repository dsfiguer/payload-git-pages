import { GitGlobal, GitPage, loadGlobal, loadPage } from '@dsfiguer/payload-git-pages/server'
import { seoMetadata } from '@dsfiguer/payload-git-pages/site'
import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers.js'
import { notFound } from 'next/navigation.js'
import { getPayload } from 'payload'
import React, { cache } from 'react'

import { header } from '../../../gitPages.js'
import { SiteGlobal, SitePage } from '../site.js'

export const dynamic = 'force-dynamic'

type Props = {
  params: Promise<{ slug?: string[] }>
  searchParams: Promise<{ draft?: string | string[]; locale?: string | string[] }>
}

// `?locale=` picks the language; real sites usually route by path (`/es/...`) instead.
// `?draft=1` shows the saved drafts of the page and the header, but only to a logged-in admin.
const load = cache(async (slug: string, requestedLocale: string | undefined, draft: boolean) => {
  const payload = await getPayload({ config })
  const { localization } = payload.config
  const locale = localization ? (requestedLocale ?? localization.defaultLocale) : undefined
  if (localization && locale && !localization.localeCodes.includes(locale)) {
    notFound()
  }
  const args = { draftHeaders: draft ? await headers() : undefined, locale, payload }
  const [page, headerDocument] = await Promise.all([
    loadPage({ ...args, slug }),
    loadGlobal({ ...args, slug: header.slug }),
  ])
  if (!page) {
    notFound()
  }
  return {
    args,
    content: page.content,
    draft,
    draftShown: page.draftShown || (headerDocument?.draftShown ?? false),
    locales: localization ? localization.localeCodes : [],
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
  const { args, draft, draftShown, locales, slug } = await load(...(await parseProps(props)))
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
              aria-current={code === args.locale ? 'true' : undefined}
              href={`/${slug === 'home' ? '' : slug}?locale=${code}${draft ? '&draft=1' : ''}`}
              key={code}
            >
              {code}
            </a>
          ))}
        </nav>
      )}
      <GitPage {...args} render={SitePage} slug={slug}>
        <GitGlobal {...args} render={SiteGlobal} slug={header.slug} />
      </GitPage>
    </>
  )
}
