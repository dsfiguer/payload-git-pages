import { gitPages } from '@dsfiguer/payload-git-pages'
import type { Plugin } from 'payload'

import { pages, sections } from './content.js'

export const plugins: Plugin[] = [
  gitPages({
    pages,
    preview: { url: ({ slug }) => (slug === 'home' ? '/' : `/${slug}`) },
    sections,
  }),
]
