import { IMAGE_FIELD_MARK } from './constants.js'
import { asObject, type JsonObject } from './objects.js'

/**
 * The part of a Payload field the shared code reads. Payload's `Field` and `ClientField` both
 * satisfy it, so server and client use the same functions without casts.
 */
export type FieldShape = {
  admin?: { custom?: unknown }
  blockReferences?: readonly unknown[]
  blocks?: readonly { fields: readonly FieldShape[]; slug: string }[]
  defaultValue?: unknown
  fields?: readonly FieldShape[]
  hasMany?: boolean
  label?: unknown
  localized?: boolean
  name?: string
  options?: readonly unknown[]
  tabs?: readonly TabShape[]
  type: string
}

export type TabShape = {
  fields: readonly FieldShape[]
  label?: unknown
  localized?: boolean
  name?: string
}

/** The part of a section type the shared code reads; `SectionDefinition` satisfies it. */
export type SectionShape = {
  fields: readonly FieldShape[]
  label: string
  slug: string
  summaryField?: string
}

/** A field that holds data. Named tabs are returned as groups, so there is no `tabs` type. */
export type DataField = FieldShape & { name: string }

/** A Payload field error at a content path (`sections.hero.heading`, `seo.title`). */
export type FieldError = { message: string; path: string }

/**
 * The fields that hold data, as stored: rows, collapsibles, unnamed groups and unnamed tabs are
 * flattened into their parent; a named tab becomes a group; `ui` fields are dropped.
 */
export const dataFields = (fields: readonly FieldShape[]): DataField[] =>
  fields.flatMap((field): DataField[] => {
    if (field.type === 'row' || field.type === 'collapsible') {
      return dataFields(field.fields ?? [])
    }
    if (field.type === 'tabs') {
      return (field.tabs ?? []).flatMap((tab): DataField[] =>
        tab.name
          ? [
              {
                name: tab.name,
                type: 'group',
                fields: tab.fields,
                label: tab.label,
                localized: tab.localized,
              },
            ]
          : dataFields(tab.fields),
      )
    }
    if (field.type === 'ui') {
      return []
    }
    if (field.name === undefined || field.name === '') {
      return field.type === 'group' ? dataFields(field.fields ?? []) : []
    }
    return [{ ...field, name: field.name }]
  })

/** A missing value's default: a static `defaultValue`, else an empty value of the field's type. */
export const emptyValue = (field: DataField): unknown => {
  if (field.defaultValue !== undefined && typeof field.defaultValue !== 'function') {
    return field.defaultValue
  }
  switch (field.type) {
    case 'array':
    case 'blocks':
      return []
    case 'checkbox':
      return false
    case 'code':
    case 'email':
    case 'text':
    case 'textarea':
      return ''
    case 'group':
      return Object.fromEntries(
        dataFields(field.fields ?? []).map((child) => [child.name, emptyValue(child)]),
      )
    default:
      return null
  }
}

export const isImageField = (field: FieldShape): boolean =>
  asObject(field.admin?.custom).gitPages === IMAGE_FIELD_MARK

/** The fields of one array row or block row; undefined for a block type the config does not know. */
export const rowFields = (field: DataField, row: JsonObject): readonly FieldShape[] | undefined => {
  if (field.type === 'array') {
    return field.fields ?? []
  }
  return field.blocks?.find((block) => block.slug === row.blockType)?.fields
}

const capitalize = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1)

/** Payload's label rule: the field's `label` when it is a string, else its name made readable. */
export const labelOf = (field: { label?: unknown; name: string }): string =>
  typeof field.label === 'string'
    ? field.label
    : field.name
        .trim()
        .split(/[\s-]/)
        .filter(Boolean)
        .map((word) => capitalize(word.split(/(?=[A-Z])/).join(' ')))
        .join(' ')
