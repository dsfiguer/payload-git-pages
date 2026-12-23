import {
  defineSection,
  imageField,
  linkField,
  type PageDefinition,
} from '@dsfiguer/payload-git-pages'

const hero = defineSection({
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', required: true },
    imageField({ name: 'image' }),
    linkField({ name: 'link' }),
  ],
  label: 'Hero',
  summaryField: 'heading',
})

export const sections = [hero]

export const pages: PageDefinition[] = [
  { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] },
]
