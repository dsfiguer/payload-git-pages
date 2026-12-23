import { GitPage, loadPage } from '@dsfiguer/payload-git-pages/server'
import { seoMetadata } from '@dsfiguer/payload-git-pages/site'
import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers.js'
import { getPayload } from 'payload'

import { SitePage } from './site.js'

type Props = { searchParams: Promise<{ draft?: string | string[] }> }

// `?draft=1` shows the saved draft, but only to a logged-in admin.
const loadArgs = async ({ searchParams }: Props) => ({
  draftHeaders: (await searchParams).draft === '1' ? await headers() : undefined,
  payload: await getPayload({ config }),
  slug: 'home',
})

export async function generateMetadata(props: Props): Promise<Metadata> {
  const loaded = await loadPage(await loadArgs(props))
  return loaded ? seoMetadata(loaded.content.seo) : {}
}

export default async function HomePage(props: Props) {
  return <GitPage {...await loadArgs(props)} render={SitePage} />
}
