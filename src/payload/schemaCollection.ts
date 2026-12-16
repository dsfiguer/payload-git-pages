import type { CollectionConfig, Config, Field } from 'payload'

import { validateImage } from '../fields/helpers.js'
import type { ResolvedOptions } from '../options.js'
import { componentPath } from '../shared/componentPaths.js'
import { FIELDS_COLLECTION_SLUG } from '../shared/constants.js'
import { isImageField } from '../shared/fields.js'
import { seoFields } from '../shared/seo.js'
import { sectionEditor } from './lexical.js'

type PrepareContext = { hasEditor: boolean; maxBytes: number; publicPath: string }

const pascalCase = (slug: string): string =>
  slug
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

/**
 * A copy of `fields` ready for the schema collection: image fields get their upload input and
 * validation, and rich text without its own editor gets the config's editor minus id-storing
 * features. The field rules were checked by `resolveOptions`.
 */
const prepareFields = (fields: readonly Field[], context: PrepareContext): Field[] =>
  fields.map((field) => prepareField(copyField(field), context))

// A copy, with `admin`: Payload's sanitizing mutates fields, and the host's section definitions
// are shared by every page, the client and other configs built from them.
const copyField = (field: Field): Field => {
  const copy = field.admin ? { ...field, admin: { ...field.admin } } : { ...field }
  // Spreading a Field union loses the member, so TypeScript needs to be told it is still a Field.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return copy as Field
}

const prepareField = (field: Field, context: PrepareContext): Field => {
  if (isImageField(field)) {
    // The image field is a json field with a custom component; the spread loses that it is a Field.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    return {
      ...field,
      admin: {
        ...field.admin,
        components: {
          ...field.admin?.components,
          Field: {
            clientProps: { maxBytes: context.maxBytes, publicPath: context.publicPath },
            path: componentPath('client', 'ImageField'),
          },
        },
      },
      validate: validateImage(`${context.publicPath}/`),
    } as Field
  }
  if (field.type === 'richText') {
    return field.editor || !context.hasEditor ? field : { ...field, editor: sectionEditor }
  }
  if (field.type === 'blocks') {
    return {
      ...field,
      blocks: field.blocks.map((block) => ({
        ...block,
        fields: prepareFields(block.fields, context),
      })),
    }
  }
  if (field.type === 'tabs') {
    return {
      ...field,
      tabs: field.tabs.map((tab) => ({ ...tab, fields: prepareFields(tab.fields, context) })),
    }
  }
  if ('fields' in field) {
    return { ...field, fields: prepareFields(field.fields, context) }
  }
  return field
}

/** A page's or global's group: its sections, then `extraGroups` (a page's SEO). */
const documentGroup = (
  options: ResolvedOptions,
  page: { label: string; sections: readonly { id: string; type: string }[]; slug: string },
  context: PrepareContext,
  extraGroups: Field[],
): Field => ({
  name: page.slug,
  type: 'group',
  admin: { readOnly: false },
  fields: [
    {
      name: 'sections',
      type: 'group',
      fields: page.sections.flatMap(({ id, type }): Field[] => {
        const section = options.sections.find(({ slug }) => slug === type)
        return section
          ? [
              {
                name: id,
                type: 'group',
                fields: prepareFields(section.fields, context),
                label: section.label,
              },
            ]
          : []
      }),
    },
    ...extraGroups,
  ],
  label: page.label,
  virtual: true,
})

/**
 * The hidden collection that carries the fields: every page as a virtual group (no database
 * columns) with its sections and SEO, every global as one with its sections, plus `_types`, one group per section type with its
 * `interfaceName`, so `payload generate:types` emits one interface per section type. Nothing is
 * ever written to it; it exists for form state, validation and types.
 */
export const createSchemaCollection = (
  options: ResolvedOptions,
  hostConfig: Pick<Config, 'editor'>,
): CollectionConfig => {
  const context: PrepareContext = {
    hasEditor: Boolean(hostConfig.editor),
    maxBytes: options.media.maxBytes,
    publicPath: options.media.publicPath,
  }
  return {
    slug: FIELDS_COLLECTION_SLUG,
    access: {
      create: () => false,
      delete: () => false,
      read: () => false,
      update: () => false,
    },
    admin: { hidden: true },
    fields: [
      ...options.pages.map((page) =>
        documentGroup(options, page, context, [
          { name: 'seo', type: 'group', fields: prepareFields(seoFields, context) },
        ]),
      ),
      ...options.globals.map((global) => documentGroup(options, global, context, [])),
      {
        name: '_types',
        type: 'group',
        admin: { hidden: true, readOnly: false },
        fields: options.sections.map((section): Field => ({
          name: section.slug,
          type: 'group',
          fields: prepareFields(section.fields, context),
          interfaceName: section.interfaceName ?? `${pascalCase(section.slug)}Section`,
        })),
        virtual: true,
      },
    ],
    graphQL: false,
    timestamps: true,
  }
}
