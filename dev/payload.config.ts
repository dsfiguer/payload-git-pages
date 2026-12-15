import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { gitPages, imageField } from '@dsfiguer/payload-git-pages'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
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

export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    {
      slug: 'posts',
      fields: [],
    },
    {
      slug: 'media',
      fields: [],
      upload: {
        staticDir: path.join(temporaryDirectory, 'media'),
      },
    },
  ],
  db: databaseAdapter(),
  editor: lexicalEditor(),
  email: process.env.PPW_MAILPIT === '1' ? mailpitAdapter() : testEmailAdapter,
  onInit: async (payload) => {
    await seed(payload)
  },
  plugins: [
    gitPages({
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir: path.join(temporaryDirectory, 'site'),
      sections: [
        {
          slug: 'hero',
          fields: [
            { name: 'heading', type: 'text', required: true },
            { name: 'body', type: 'textarea' },
            imageField({ name: 'image' }),
          ],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'test-secret_key',
  sharp,
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
