'use client'

/* oxlint-disable typescript/no-unsafe-type-assertion -- `image` is an `ImageValue`, which the generated interfaces type as JSON */
/* oxlint-disable next/no-html-link-for-pages -- `next/link` does not type-check as a JSX component under NodeNext, and plain links are enough for the dev site */
/* oxlint-disable next/no-img-element -- the images come from the dev site's own media route */

import type { ImageValue } from '@dsfiguer/payload-git-pages'
import {
  createSite,
  type SectionComponentProps,
  type SiteLayoutProps,
} from '@dsfiguer/payload-git-pages/site-client'
import { RichText } from '@payloadcms/richtext-lexical/react'
import React from 'react'

import type { sections } from '../../gitPages.js'
import type {
  CalloutSection,
  HeroSection,
  MenuSection,
  ServicesListSection,
} from '../../payload-types.js'

type Link = { label?: null | string; url?: null | string }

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

const Hero = ({ attributes, section }: SectionComponentProps<HeroSection>) => (
  <section {...attributes} style={{ padding: 24 }}>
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

const ServicesList = ({ attributes, section }: SectionComponentProps<ServicesListSection>) => (
  <section {...attributes} style={{ padding: 24 }}>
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

const Callout = ({ attributes, section }: SectionComponentProps<CalloutSection>) => (
  <section
    {...attributes}
    style={{ border: section.showBorder ? '2px solid #3b82f6' : 'none', margin: 24, padding: 16 }}
  >
    {section.body && <RichText data={section.body} />}
    <LinkAnchor link={section.link} />
  </section>
)

// The header global's menu, in the visitor's language.
const Menu = ({ attributes, section }: SectionComponentProps<MenuSection>) => (
  <nav {...attributes} style={{ display: 'flex', gap: 16, padding: 16 }}>
    {section.items?.map((row, index) => (
      <LinkAnchor key={row.id ?? index} link={row.link} />
    ))}
    <a href="/admin/site-pages">Admin</a>
  </nav>
)

const themeStyles = {
  dark: { background: '#111827', color: '#f9fafb', minHeight: '100vh' },
  light: { background: '#ffffff', color: '#111827', minHeight: '100vh' },
} as const

const ThemedMain = ({ children, content }: SiteLayoutProps) => {
  const theme = content.theme ?? 'light'
  return (
    <main className={`theme-${theme}`} style={themeStyles[theme]}>
      <style>{'.theme-dark a { color: #93c5fd; }'}</style>
      {children}
    </main>
  )
}

const site = createSite<typeof sections>({
  components: {
    callout: Callout,
    hero: Hero,
    menu: Menu,
    'services-list': ServicesList,
  },
  layout: ThemedMain,
})

export const SitePage = site.Page
export const SiteGlobal = site.Global
