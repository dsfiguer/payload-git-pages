'use client'

/* oxlint-disable typescript/no-unsafe-type-assertion -- `image` is an `ImageValue`, which the generated interfaces type as JSON */
/* oxlint-disable next/no-img-element -- a plain image keeps the example small */

import type { ImageValue } from '@dsfiguer/payload-git-pages'
import { createSite, type SectionComponentProps } from '@dsfiguer/payload-git-pages/site-client'

import type { sections } from '../../content.js'
import type { HeroSection } from '../../payload-types.js'

const Hero = ({ attributes, section }: SectionComponentProps<HeroSection>) => {
  const image = section.image as ImageValue | null | undefined
  return (
    <section {...attributes}>
      <h1>{section.heading}</h1>
      {image?.src && <img alt={image.alt} src={image.src} />}
      {section.link?.url && <a href={section.link.url}>{section.link.label || section.link.url}</a>}
    </section>
  )
}

const site = createSite<typeof sections>({ components: { hero: Hero } })

export const SitePage = site.Page
