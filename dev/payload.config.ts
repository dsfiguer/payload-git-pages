import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { type GitPagesOptions, gitPages } from '@dsfiguer/payload-git-pages'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { formBuilderPlugin } from '@payloadcms/plugin-form-builder'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig, type CollectionConfig } from 'payload'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import sharp from 'sharp'

import {
  contentDir,
  defaultLocale,
  globals,
  globalsDir,
  mediaDir,
  pagePath,
  pages,
  sections,
  siteRoot,
} from './gitPages.js'
import { viewerUser, writerUser } from './helpers/credentials.js'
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

/** What the browser tests' limited users may not do; everyone else may do everything. */
const deniedActions = new Map([
  [viewerUser.email, 'edit'],
  [writerUser.email, 'publish'],
])

const gitPagesOptions: GitPagesOptions = {
  access: ({ action, req }) => deniedActions.get(req.user?.email ?? '') !== action,
  contentDir,
  globals,
  globalsDir,
  hooks: {
    // A site would revalidate its cache here.
    afterPublish: ({ kind, req, sha, slug }) => {
      req.payload.logger.info(`Published ${kind} "${slug}"${sha ? ` in commit ${sha}` : ''}`)
    },
  },
  links: {
    extra: () => [
      { label: 'Payload documentation', url: 'https://payloadcms.com/docs' },
      { label: 'Contact by email', url: 'mailto:hello@example.com' },
    ],
    pageUrl: pagePath,
  },
  media: { dir: mediaDir },
  pages,
  preview: {
    url: ({ locale, slug }) =>
      `/${slug === 'home' ? '' : slug}${locale ? `?locale=${locale}` : ''}`,
  },
  rootDir: siteRoot,
  // The scheduler sends this secret to /api/git-pages/publish-due.
  schedule: { secret: process.env.GIT_PAGES_CRON_SECRET ?? 'dev-only-schedule-secret' },
  sections,
}

/** Uploads kept by Payload, next to the images the plugin keeps in git. */
const media: CollectionConfig = {
  slug: 'media',
  access: { read: () => true },
  fields: [{ name: 'alt', type: 'text' }],
  upload: { mimeTypes: ['image/*'], staticDir: path.join(temporaryDirectory, 'media') },
}

export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [media],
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
    defaultLocale,
    fallback: true,
    locales: [
      { code: 'en', label: 'English' },
      { code: 'es', label: 'Spanish' },
    ],
  },
  onInit: async (payload) => {
    await seed(payload, { siteRoot })
  },
  plugins: [
    // Only the field types the dev site's form renders.
    formBuilderPlugin({ fields: { country: false, message: false, number: false, state: false } }),
    gitPages(gitPagesOptions),
  ],
  secret: process.env.PAYLOAD_SECRET || 'test-secret_key',
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
