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
import React, { useState } from 'react'

import type { sections } from '../../gitPages.js'
import type {
  CalloutSection,
  ContactSection,
  Form,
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
          <Image image={item.photo as ImageValue | null | undefined} />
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

type FormField = NonNullable<Form['fields']>[number]

const FormInput = ({ field }: { field: FormField }) => {
  const props = { id: field.name, name: field.name, required: field.required ?? false }
  switch (field.blockType) {
    case 'checkbox':
      return <input {...props} defaultChecked={field.defaultValue ?? false} type="checkbox" />
    case 'select':
      return (
        <select {...props} defaultValue={field.defaultValue ?? ''}>
          <option value="">{field.placeholder}</option>
          {field.options?.map(({ label, value }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )
    case 'textarea':
      return <textarea {...props} defaultValue={field.defaultValue ?? ''} rows={4} />
    case 'email':
      return <input {...props} type="email" />
    default:
      return <input {...props} defaultValue={field.defaultValue ?? ''} type="text" />
  }
}

const submittedValue = (field: FormField, data: FormData): string => {
  const value = data.get(field.name)
  if (field.blockType === 'checkbox') {
    return value === null ? 'no' : 'yes'
  }
  return typeof value === 'string' ? value : ''
}

/** A form of the form builder plugin, answered to its `form-submissions` collection. */
const ContactForm = ({ form }: { form: Form }) => {
  const [status, setStatus] = useState<'failed' | 'idle' | 'sending' | 'sent'>('idle')
  const fields = form.fields ?? []

  const submit = async (data: FormData): Promise<void> => {
    setStatus('sending')
    try {
      const response = await fetch('/api/form-submissions', {
        body: JSON.stringify({
          form: form.id,
          submissionData: fields.map((field) => ({
            field: field.name,
            value: submittedValue(field, data),
          })),
        }),
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      })
      setStatus(response.ok ? 'sent' : 'failed')
    } catch {
      setStatus('failed')
    }
  }

  if (status === 'sent') {
    return (
      <output>
        {form.confirmationMessage ? (
          <RichText data={form.confirmationMessage} />
        ) : (
          'Your message was sent.'
        )}
      </output>
    )
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        void submit(new FormData(event.currentTarget))
      }}
      style={{ display: 'grid', gap: 12, maxWidth: 480 }}
    >
      {fields.map((field) => (
        <div
          key={field.id ?? field.name}
          style={{ display: 'grid', gap: 4, justifyItems: 'start' }}
        >
          <label htmlFor={field.name}>{field.label || field.name}</label>
          <FormInput field={field} />
        </div>
      ))}
      {status === 'failed' && <p role="alert">Your message was not sent. Try again.</p>}
      <button disabled={status === 'sending'} type="submit">
        {form.submitButtonLabel || 'Submit'}
      </button>
    </form>
  )
}

// `form` and `photo` are the documents, or null when one was deleted or is not public.
const Contact = ({
  attributes,
  section: { form, heading, photo },
}: SectionComponentProps<ContactSection>) => (
  <section {...attributes} style={{ padding: 24 }}>
    <h2>{heading}</h2>
    {typeof photo === 'object' && photo?.url && (
      <img alt={photo.alt ?? ''} src={photo.url} style={{ height: 'auto', maxWidth: '100%' }} />
    )}
    {typeof form === 'object' && form && <ContactForm form={form} key={form.id} />}
  </section>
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
    contact: Contact,
    hero: Hero,
    menu: Menu,
    'services-list': ServicesList,
  },
  layout: ThemedMain,
})

export const SitePage = site.Page
export const SiteGlobal = site.Global
