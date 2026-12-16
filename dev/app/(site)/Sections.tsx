'use client'

/* oxlint-disable typescript/no-unsafe-type-assertion -- the section values are typed by the generated section interfaces; `image` is an `ImageValue` */
/* oxlint-disable next/no-html-link-for-pages -- `next/link` does not type-check as a JSX component under NodeNext, and plain links are enough for the dev site */
/* oxlint-disable next/no-img-element -- the images come from the dev site's own media route */

import { sectionAttrs } from '@dsfiguer/payload-git-pages/site'
import { useLiveGlobal, useLivePage } from '@dsfiguer/payload-git-pages/site-client'
import { RichText } from '@payloadcms/richtext-lexical/react'
import React from 'react'

import type { GlobalContent, ImageValue, PageContent } from '../../../src/types.js'
import type {
  CalloutSection,
  HeroSection,
  MenuSection,
  ServicesListSection,
} from '../../payload-types.js'

type Link = { label?: null | string; url?: null | string }

// oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the caller names the generated section interface
const sectionOf = <Section,>(values: Record<string, unknown>): Section => values as Section

const LinkAnchor = ({ link }: { link: Link | null | undefined }) =>
  link?.url ? <a href={link.url}>{link.label || link.url}</a> : null

const Image = ({ image }: { image: ImageValue | null | undefined }) =>
  image?.src ? (
    <img
      alt={image.alt}
      height={image.height ?? undefined}
      src={image.src}
      style={{ height: 'auto', maxWidth: '100%' }}
      width={image.width ?? undefined}
    />
  ) : null

const Hero = ({ id, section }: { id: string; section: HeroSection }) => (
  <section {...sectionAttrs(id)} style={{ padding: 24 }}>
    <h1>{section.heading}</h1>
    {section.text && <RichText data={section.text} />}
    <Image image={section.image as ImageValue | null | undefined} />
    <p style={{ display: 'flex', gap: 16 }}>
      {section.links?.map((row, index) => (
        <LinkAnchor key={row.id ?? index} link={row.link} />
      ))}
    </p>
  </section>
)

const ServicesList = ({ id, section }: { id: string; section: ServicesListSection }) => (
  <section {...sectionAttrs(id)} style={{ padding: 24 }}>
    <h2>{section.heading}</h2>
    <ul
      style={{
        display: 'grid',
        gap: 16,
        gridTemplateColumns: `repeat(${section.columns ?? '2'}, 1fr)`,
        listStyle: 'none',
        padding: 0,
      }}
    >
      {section.items?.map((item, index) => (
        <li key={item.id ?? index} style={{ fontWeight: item.featured ? 700 : 400 }}>
          <h3>{item.title}</h3>
          {item.description && <p>{item.description}</p>}
        </li>
      ))}
    </ul>
  </section>
)

const Callout = ({ id, section }: { id: string; section: CalloutSection }) => (
  <section
    {...sectionAttrs(id)}
    style={{ border: section.showBorder ? '2px solid #3b82f6' : 'none', margin: 24, padding: 16 }}
  >
    {section.body && <RichText data={section.body} />}
    <LinkAnchor link={section.link} />
  </section>
)

const HEADER_SLUG = 'header'

// The header global's menu, in the visitor's language; it updates live while the global is edited.
const SiteHeader = ({ initial }: { initial: GlobalContent }) => {
  const { sections: values } = useLiveGlobal(HEADER_SLUG, initial)
  const menu = values.menu && sectionOf<MenuSection>(values.menu)
  return (
    <nav
      {...sectionAttrs('menu', { global: HEADER_SLUG })}
      style={{ display: 'flex', gap: 16, padding: 16 }}
    >
      {menu?.items?.map((row, index) => (
        <LinkAnchor key={row.id ?? index} link={row.link} />
      ))}
      <a href="/admin/site-pages">Admin</a>
    </nav>
  )
}

const themeStyles = {
  dark: { background: '#111827', color: '#f9fafb', minHeight: '100vh' },
  light: { background: '#ffffff', color: '#111827', minHeight: '100vh' },
} as const

export function Sections({
  header: initialHeader,
  initial,
  sections,
}: {
  header: GlobalContent
  initial: PageContent
  sections: readonly { id: string; type: string }[]
}) {
  const { sections: values, theme = 'light' } = useLivePage(initial)
  return (
    <main className={`theme-${theme}`} style={themeStyles[theme]}>
      <style>{'.theme-dark a { color: #93c5fd; }'}</style>
      <SiteHeader initial={initialHeader} />
      {sections.map(({ id, type }) => {
        const section = values[id]
        if (!section) {
          return null
        }
        switch (type) {
          case 'callout':
            return <Callout id={id} key={id} section={sectionOf<CalloutSection>(section)} />
          case 'hero':
            return <Hero id={id} key={id} section={sectionOf<HeroSection>(section)} />
          case 'services-list':
            return (
              <ServicesList id={id} key={id} section={sectionOf<ServicesListSection>(section)} />
            )
          default:
            return null
        }
      })}
    </main>
  )
}
