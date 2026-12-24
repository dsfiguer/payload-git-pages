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
  maxDepth?: number
  name?: string
  options?: readonly unknown[]
  relationTo?: string | readonly string[]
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

const mapChildren = (group: DataField, each: (field: DataField) => unknown): JsonObject =>
  Object.fromEntries(dataFields(group.fields ?? []).map((child) => [child.name, each(child)]))

/** An empty value of the field's type, null where the type has none. */
export const blankValue = (field: DataField): unknown => {
  switch (field.type) {
    case 'array':
    case 'blocks':
      return []
    case 'checkbox':
      return false
    case 'code':
    case 'email':
    case 'textarea':
      return ''
    case 'text':
      return field.hasMany ? [] : ''
    case 'group':
      return mapChildren(field, blankValue)
    default:
      return null
  }
}

export const hasStaticDefault = (field: DataField): boolean =>
  field.defaultValue !== undefined && typeof field.defaultValue !== 'function'

/** A missing value's default: a static `defaultValue`, else an empty value of the field's type. */
export const emptyValue = (field: DataField): unknown => {
  if (hasStaticDefault(field)) {
    return field.defaultValue
  }
  return field.type === 'group' ? mapChildren(field, emptyValue) : blankValue(field)
}

/** What a form starts with where nothing is stored: `defaultValue`s, and null for the rest. */
export const initialValue = (field: DataField): unknown => {
  if (hasStaticDefault(field)) {
    return field.defaultValue
  }
  return field.type === 'group' ? mapChildren(field, initialValue) : null
}

/** Null for a field, and for each field of a group: a locale that has no value of its own. */
export const unsetValue = (field: DataField): unknown =>
  field.type === 'group' ? mapChildren(field, unsetValue) : null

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

/** The admin's language; Payload's `i18n` satisfies it. Label functions are called with its `t`. */
export type LabelLanguage = { fallbackLanguage?: string; language: string; t?: unknown }

type LabelFunction = (args: { i18n: LabelLanguage; t: unknown }) => unknown

const isLabelFunction = (label: unknown): label is LabelFunction => typeof label === 'function'

/**
 * A label as text: a string, or the entry of a per-language label for `language`, else for its
 * fallback, else the first one, as Payload picks it. A label function, which only the server has,
 * is called. Undefined for anything else, such as a React element.
 */
export const labelText = (label: unknown, language?: LabelLanguage): string | undefined => {
  if (typeof label === 'string') {
    return label
  }
  if (isLabelFunction(label)) {
    return language?.t ? labelText(label({ i18n: language, t: language.t }), language) : undefined
  }
  const byLanguage = asObject(label)
  if ('$$typeof' in byLanguage) {
    return undefined
  }
  const text = [
    byLanguage[language?.language ?? ''],
    byLanguage[language?.fallbackLanguage ?? ''],
    ...Object.values(byLanguage),
  ].find((entry) => typeof entry === 'string' && entry !== '')
  return typeof text === 'string' ? text : undefined
}

/** Payload's label rule: the field's `label` when it has one, else its name made readable. */
export const labelOf = (
  field: { label?: unknown; name: string },
  language?: LabelLanguage,
): string =>
  labelText(field.label, language) ??
  field.name
    .trim()
    .split(/[\s-]/)
    .filter(Boolean)
    .map((word) => capitalize(word.split(/(?=[A-Z])/).join(' ')))
    .join(' ')
