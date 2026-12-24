'use client'

import type { PageContent } from '@dsfiguer/payload-git-pages'
import { sectionAttrs } from '@dsfiguer/payload-git-pages/site'
import { useConnectedSections, useLivePage } from '@dsfiguer/payload-git-pages/site-client'

// Outside the component, so it lists every section, also one that is empty now.
const sectionIds = ['hero']

export const Home = ({ initial }: { initial: PageContent }) => {
  const { sections } = useLivePage(initial, { slug: 'home' })
  useConnectedSections({ kind: 'page', sectionIds, slug: 'home' })
  const heading = sections.hero?.heading
  return (
    <section {...sectionAttrs('hero')}>
      <h1>{typeof heading === 'string' ? heading : ''}</h1>
    </section>
  )
}
