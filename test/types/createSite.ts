/** Type tests, checked by `pnpm typecheck`: an unused `@ts-expect-error` fails it. */

import { defineSection } from '@dsfiguer/payload-git-pages'
import { createSite, type SectionComponentProps } from '@dsfiguer/payload-git-pages/site-client'

const hero = defineSection({ slug: 'hero', fields: [], label: 'Hero' })
const quote = defineSection({ slug: 'quote', fields: [], label: 'Quote' })
const sections = [hero, quote]
const widened: { slug: string }[] = sections

const Section = (_: SectionComponentProps<never>): null => null

// One component per slug compiles, so each error below is about what its line changes.
createSite<typeof sections>({ components: { hero: Section, quote: Section } })

createSite<typeof sections>({
  // @ts-expect-error -- "quote" has no component
  components: { hero: Section },
})

createSite<typeof sections>({
  components: {
    hero: Section,
    quote: Section,
    // @ts-expect-error -- no section has the slug "banner"
    banner: Section,
  },
})

createSite<typeof widened>({
  // @ts-expect-error -- the slugs are plain strings, without defineSection()
  components: { hero: Section, quote: Section },
})
