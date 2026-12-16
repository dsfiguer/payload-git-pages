import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  type GitPagesOptions,
  gitPages,
  imageField,
  linkField,
  type PageDefinition,
  type SectionDefinition,
} from '@dsfiguer/payload-git-pages'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import sharp from 'sharp'

import { databaseAdapter } from './helpers/databaseAdapter.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'
import { testEmailAdapter } from './helpers/testEmailAdapter.js'
import { seed } from './seed.js'

const dirname = path.dirname(fileURLToPath(import.meta.url))

process.env.ROOT_DIR ??= dirname

const mailpitAdapter = () =>
  nodemailerAdapter({
    defaultFromAddress: 'dev@payloadcms.com',
    defaultFromName: 'Payload Dev',
    transportOptions: { host: 'localhost', port: 1125, secure: false },
  })

const siteRoot = path.join(temporaryDirectory, 'site')

const hero: SectionDefinition = {
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', localized: true, maxLength: 80, required: true },
    { name: 'text', type: 'richText', localized: true },
    imageField({ name: 'image' }),
    {
      name: 'theme',
      type: 'select',
      defaultValue: 'light',
      options: [
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' },
      ],
    },
    { name: 'links', type: 'array', fields: [linkField({ name: 'link', localized: true })] },
  ],
  label: 'Hero',
  summaryField: 'heading',
}

const servicesList: SectionDefinition = {
  slug: 'services-list',
  fields: [
    { name: 'heading', type: 'text', localized: true },
    {
      name: 'items',
      type: 'array',
      fields: [
        { name: 'title', type: 'text', localized: true, required: true },
        { name: 'description', type: 'textarea', localized: true },
        { name: 'featured', type: 'checkbox' },
      ],
    },
    {
      name: 'columns',
      type: 'select',
      defaultValue: '2',
      options: [
        { label: 'Two columns', value: '2' },
        { label: 'Three columns', value: '3' },
      ],
    },
  ],
  label: 'Services list',
  summaryField: 'heading',
}

const callout: SectionDefinition = {
  slug: 'callout',
  fields: [
    { name: 'body', type: 'richText', localized: true },
    linkField({ name: 'link', localized: true }),
    { name: 'showBorder', type: 'checkbox', defaultValue: true },
  ],
  label: 'Callout',
}

const home: PageDefinition = {
  slug: 'home',
  label: 'Home',
  sections: [
    { id: 'hero', type: 'hero' },
    { id: 'services', type: 'services-list' },
  ],
}

const aboutUs: PageDefinition = {
  slug: 'about-us',
  label: 'About us',
  sections: [
    { id: 'intro', type: 'hero' },
    { id: 'note', type: 'callout' },
  ],
}

const gitPagesOptions: GitPagesOptions = {
  pages: [home, aboutUs],
  preview: {
    url: ({ locale, slug }) =>
      `/${slug === 'home' ? '' : slug}${locale ? `?locale=${locale}` : ''}`,
  },
  rootDir: siteRoot,
  // The scheduler sends this secret to /api/git-pages/publish-due.
  schedule: { secret: process.env.GIT_PAGES_CRON_SECRET ?? 'dev-only-schedule-secret' },
  sections: [hero, servicesList, callout],
}

export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [],
  db: databaseAdapter(),
  editor: lexicalEditor(),
  email: process.env.PPW_MAILPIT === '1' ? mailpitAdapter() : testEmailAdapter,
  // Spanish admin with two plugin strings translated: the rest falls back to the plugin's English.
  i18n: {
    supportedLanguages: { en, es },
    translations: {
      es: {
        'git-pages': { pageNotFound: 'Página no encontrada', saveDraft: 'Guardar borrador' },
      },
    },
  },
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Spanish' },
    ],
  },
  onInit: async (payload) => {
    await seed(payload, { siteRoot })
  },
  plugins: [gitPages(gitPagesOptions)],
  secret: process.env.PAYLOAD_SECRET || 'test-secret_key',
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
