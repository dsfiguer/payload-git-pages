import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { gitPages, imageField, linkField } from '@dsfiguer/payload-git-pages'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig } from 'payload'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [{ slug: 'posts', fields: [] }],
  db: sqliteAdapter({
    client: { url: process.env.DATABASE_URI || process.env.DATABASE_URL || 'file:./fresh.db' },
  }),
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: ['en', 'es'],
  },
  plugins: [
    gitPages({
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      sections: [
        {
          slug: 'hero',
          fields: [
            { name: 'heading', type: 'text', localized: true, required: true },
            imageField({ name: 'image' }),
            linkField({ name: 'link' }),
          ],
          label: 'Hero',
          summaryField: 'heading',
        },
      ],
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'fresh-install-secret',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
