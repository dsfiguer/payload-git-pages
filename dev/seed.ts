import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { Payload } from 'payload'
import sharp from 'sharp'

import { normalizePage, serializeContent } from '../src/shared/content.js'
import { contentDir, globals, globalsDir, mediaDir, pages, sections } from './gitPages.js'
import { devUser, viewerUser, writerUser } from './helpers/credentials.js'

const heroImageFile = 'dev-hero.png'

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [
          { type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text, version: 1 },
        ],
        direction: 'ltr' as const,
        format: '' as const,
        indent: 0,
        textFormat: 0,
        version: 1,
      },
    ],
    direction: 'ltr' as const,
    format: '' as const,
    indent: 0,
    version: 1,
  },
})

const localized = (en: string, es: string) => ({ en, es })

const heroImage = {
  alt: 'A blue gradient',
  focalX: null,
  focalY: null,
  height: 600,
  src: `/content-media/${heroImageFile}`,
  width: 1200,
}

const pageFiles = (contactFormId: number | string): Record<string, unknown> => ({
  'about-us': {
    sections: {
      intro: {
        heading: localized('About us', 'Sobre nosotros'),
        links: [
          { id: 'intro-contact', link: { label: 'Contact', url: 'mailto:hello@example.com' } },
        ],
        text: { en: paragraph('We are a small team that builds fast sites.') },
      },
      note: {
        body: { en: paragraph('Click this block in the preview to edit it.') },
        link: { en: { label: 'Read more', url: '/' }, es: { label: 'Leer más', url: '/' } },
        showBorder: true,
      },
      contact: {
        form: contactFormId,
        heading: localized('Contact us', 'Contáctanos'),
      },
    },
    seo: {
      description: localized('Who we are and what we do.', 'Quiénes somos y qué hacemos.'),
      title: localized('About us', 'Sobre nosotros'),
    },
  },
  home: {
    sections: {
      hero: {
        heading: localized('Welcome', 'Bienvenidos'),
        image: heroImage,
        links: [
          { id: 'hero-about', link: { label: 'About us', url: '/about-us' } },
          { id: 'hero-docs', link: { label: 'Docs', url: 'https://payloadcms.com/docs' } },
        ],
        text: {
          en: paragraph('Pages edited in the admin, saved as JSON files.'),
          es: paragraph('Páginas editadas en el admin, guardadas como archivos JSON.'),
        },
      },
      services: {
        columns: '3',
        heading: localized('Services', 'Servicios'),
        items: [
          {
            id: 'service-design',
            description: localized('Layouts that fit every screen.', 'Diseños para cada pantalla.'),
            featured: true,
            title: localized('Design', 'Diseño'),
          },
          {
            id: 'service-build',
            description: localized('Fast pages with Next.js.', 'Páginas rápidas con Next.js.'),
            featured: false,
            title: localized('Build', 'Desarrollo'),
          },
          { id: 'service-host', featured: false, title: localized('Hosting', 'Alojamiento') },
        ],
      },
    },
    seo: {
      description: localized('A page edited with Git Pages.', 'Una página editada con Git Pages.'),
      title: localized('Home', 'Inicio'),
    },
  },
})

const globalFiles: Record<string, unknown> = {
  header: {
    sections: {
      menu: {
        items: [
          {
            id: 'menu-home',
            link: {
              en: { label: 'Home', url: '/' },
              es: { label: 'Inicio', url: '/?locale=es' },
            },
          },
          {
            id: 'menu-about',
            link: {
              en: { label: 'About us', url: '/about-us' },
              es: { label: 'Sobre nosotros', url: '/about-us?locale=es' },
            },
          },
        ],
      },
    },
  },
}

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  )

const contactFormTitle = 'Contact form'

/** The id of the seeded form, created when the database has none yet. */
const seedContactForm = async (payload: Payload): Promise<number | string> => {
  const { docs } = await payload.find({
    collection: 'forms',
    limit: 1,
    overrideAccess: true,
    where: { title: { equals: contactFormTitle } },
  })
  if (docs[0]) {
    return docs[0].id
  }
  const form = await payload.create({
    collection: 'forms',
    data: {
      confirmationMessage: paragraph('Thank you. We will answer soon.'),
      confirmationType: 'message',
      fields: [
        { name: 'name', blockType: 'text', label: 'Name', required: true },
        { name: 'email', blockType: 'email', label: 'Email', required: true },
        {
          name: 'topic',
          blockType: 'select',
          label: 'Topic',
          options: [
            { label: 'A new site', value: 'new-site' },
            { label: 'Support', value: 'support' },
          ],
        },
        { name: 'message', blockType: 'textarea', label: 'Message', required: true },
        { name: 'copy', blockType: 'checkbox', label: 'Send me a copy' },
      ],
      submitButtonLabel: 'Send',
      title: contactFormTitle,
    },
    overrideAccess: true,
  })
  return form.id
}

const seedSiteFiles = async (payload: Payload, siteRoot: string): Promise<void> => {
  const pagesDir = path.join(siteRoot, contentDir)
  const globalsPath = path.join(siteRoot, globalsDir)
  const imagesDir = path.join(siteRoot, mediaDir)
  await fs.mkdir(pagesDir, { recursive: true })
  await fs.mkdir(globalsPath, { recursive: true })
  await fs.mkdir(imagesDir, { recursive: true })

  const imagePath = path.join(imagesDir, heroImageFile)
  if (!(await exists(imagePath))) {
    const image = await sharp({
      create: {
        background: '#3b82f6',
        channels: 3,
        height: heroImage.height,
        width: heroImage.width,
      },
    })
      .png()
      .toBuffer()
    await fs.writeFile(imagePath, image)
  }

  for (const [slug, content] of Object.entries(pageFiles(await seedContactForm(payload)))) {
    const file = path.join(pagesDir, `${slug}.json`)
    const page = pages.find((candidate) => candidate.slug === slug)
    if (page && !(await exists(file))) {
      const stored = normalizePage(
        { ...page, kind: 'page' },
        sections,
        content,
        payload.config.localization,
      )
      await fs.writeFile(file, serializeContent(stored))
    }
  }

  for (const [slug, content] of Object.entries(globalFiles)) {
    const file = path.join(globalsPath, `${slug}.json`)
    const definition = globals.find((candidate) => candidate.slug === slug)
    if (definition && !(await exists(file))) {
      const stored = normalizePage(
        { ...definition, kind: 'global' },
        sections,
        content,
        payload.config.localization,
      )
      await fs.writeFile(file, serializeContent(stored))
    }
  }
}

const git = (siteRoot: string, ...args: string[]): Promise<void> =>
  new Promise((resolve, reject) => {
    execFile('git', ['-C', siteRoot, ...args], (error) => (error ? reject(error) : resolve()))
  })

const commitFiles = async (siteRoot: string, files: string[], message: string): Promise<void> => {
  await git(siteRoot, 'add', ...files)
  await git(
    siteRoot,
    '-c',
    'user.name=Dev seed',
    '-c',
    'user.email=dev@payloadcms.com',
    'commit',
    '-q',
    '-m',
    message,
  )
}

// The site root is a git repo so the editor's Versions tab and "Not committed" status have history.
const commitSiteFiles = async (siteRoot: string): Promise<void> => {
  if (await exists(path.join(siteRoot, '.git'))) {
    return
  }
  await git(siteRoot, 'init', '-q', '-b', 'main')
  // Two commits, so the repo has one that is not in the pages' history.
  await commitFiles(siteRoot, [contentDir, mediaDir], 'Seed site content')
  await commitFiles(siteRoot, ['.'], 'Add the header menu')
}

export const seed = async (payload: Payload, { siteRoot }: { siteRoot: string }) => {
  for (const user of [devUser, viewerUser, writerUser]) {
    const { totalDocs } = await payload.count({
      collection: 'users',
      overrideAccess: true,
      where: {
        email: {
          equals: user.email,
        },
      },
    })

    if (!totalDocs) {
      await payload.create({
        collection: 'users',
        data: user,
        overrideAccess: true,
      })
    }
  }

  await seedSiteFiles(payload, siteRoot)
  await commitSiteFiles(siteRoot)
}
