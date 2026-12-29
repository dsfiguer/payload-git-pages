import type { GitPagesT } from '../translations.js'
import type { ImageValue, Localization, SiteDocument, StoredContent } from '../types.js'
import { movedPositions } from './changedFields.js'
import {
  type DataField,
  dataFields,
  type FieldShape,
  isImageField,
  type LabelLanguage,
  labelOf,
  labelText,
  rowFields,
  type SectionShape,
} from './fields.js'
import { toImageValue } from './images.js'
import { flattenData, isLocaleObject, localeCodes } from './locales.js'
import { asObject, isEmptyValue, type JsonObject } from './objects.js'
import { sameOrder, shownOrder } from './order.js'
import {
  createReferenceCollector,
  isReferenceField,
  readReference,
  type Reference,
  type References,
} from './references.js'
import { richTextPlain } from './richText.js'
import { seoFieldsOf } from './seo.js'

export type FieldChange =
  | {
      after: ImageValue | null
      before: ImageValue | null
      kind: 'image'
      label: string
      path: string
    }
  | { after: string; before: string; kind: 'text'; label: string; path: string }
  | { after: string; before: string; kind: 'value'; label: string; path: string }
  | { items: ItemChange[]; kind: 'array'; label: string; path: string }

export type ItemChange = {
  changes: FieldChange[]
  /** For a moved item, its place in the old list. */
  from?: number
  /** The item's place, from 0: in the new list, and for a removed item in the old one. */
  index: number
  status: 'added' | 'changed' | 'moved' | 'removed'
}

export type SectionDiff = { changes: FieldChange[]; id: string; label: string }

export type WordPart = { op: 'add' | 'del' | 'same'; text: string }

/** A text value as shown; the entries of a list (`hasMany`) are joined. */
const asText = (value: unknown): string => {
  if (Array.isArray(value)) {
    return value.map(asText).filter(Boolean).join(', ')
  }
  return typeof value === 'string' ? value : ''
}

// Sizes follow the file and older keys (mediaId) mean nothing, so neither counts as a change.
const imageKey = (value: ImageValue | null): null | string =>
  value && JSON.stringify([value.src, value.alt, value.focalX, value.focalY])

/** A document's title, when it is known. */
export type DocumentTitle = (reference: Reference) => string | undefined

type DiffContext = {
  codes: readonly string[]
  documentTitle: DocumentTitle
  language: LabelLanguage
  t: GitPagesT
}

const TEXT_TYPES = new Set(['code', 'email', 'text', 'textarea'])

const optionLabel = (
  field: DataField,
  value: unknown,
  language: LabelLanguage,
): string | undefined => {
  if (field.type !== 'select' && field.type !== 'radio') {
    return undefined
  }
  const match = field.options?.find(
    (option) => (typeof option === 'string' ? option : asObject(option).value) === value,
  )
  return labelText(asObject(match).label, language)
}

const asDisplayValue = (field: DataField, value: unknown, context: DiffContext): string => {
  if (field.type === 'checkbox') {
    return context.t(value ? 'yes' : 'no')
  }
  if (value === null || value === undefined) {
    return ''
  }
  if (field.hasMany && Array.isArray(value)) {
    return value.map((entry: unknown) => asDisplayValue(field, entry, context)).join(', ')
  }
  return (
    optionLabel(field, value, context.language) ??
    (typeof value === 'string' ? value : JSON.stringify(value))
  )
}

const referenceEntries = (value: unknown): unknown[] =>
  (Array.isArray(value) ? value : [value]).filter((entry) => !isEmptyValue(entry))

const referenceKey = (field: DataField, value: unknown): string =>
  JSON.stringify(
    referenceEntries(value).map((entry) => {
      const reference = readReference(field, entry)
      return reference ? [reference.collection, String(reference.id)] : entry
    }),
  )

const referenceText = (field: DataField, value: unknown, documentTitle: DocumentTitle): string =>
  referenceEntries(value)
    .map((entry) => {
      const reference = readReference(field, entry)
      return reference ? (documentTitle(reference) ?? String(reference.id)) : JSON.stringify(entry)
    })
    .join(', ')

/** The listed items of an array or blocks field. Items are matched by id, else by place. */
const diffRows = (
  field: DataField,
  before: unknown,
  after: unknown,
  path: string,
  context: DiffContext,
  insideLocalized: boolean,
): ItemChange[] => {
  const beforeRows = (Array.isArray(before) ? before : []).map(asObject)
  const afterRows = (Array.isArray(after) ? after : []).map(asObject)
  const unmatched = new Map(beforeRows.map((row, index) => [row.id ?? index, { index, row }]))
  const matches = afterRows.map((row, index) => {
    const id = row.id ?? index
    const match = unmatched.get(id)
    unmatched.delete(id)
    return match
  })
  const kept = matches.flatMap((match, index) => (match ? [{ index, was: match.index }] : []))
  const moved = new Set(
    movedPositions(kept.map(({ was }) => was)).map((position) => kept[position]?.index),
  )
  const changesOf = (was: JsonObject, now: JsonObject, row: JsonObject, index: number) =>
    diffFields(
      rowFields(field, row) ?? [],
      was,
      now,
      `${path}.${index}`,
      '',
      context,
      insideLocalized,
    )
  const removed = [...unmatched.values()].map(
    ({ index, row }): ItemChange => ({
      changes: changesOf(row, {}, row, index),
      index,
      status: 'removed',
    }),
  )
  const others = afterRows.flatMap((row, index): ItemChange[] => {
    const match = matches[index]
    const changes = changesOf(match?.row ?? {}, row, row, index)
    if (!match) {
      return [{ changes, index, status: 'added' }]
    }
    if (moved.has(index)) {
      return [{ changes, from: match.index, index, status: changes.length ? 'changed' : 'moved' }]
    }
    return changes.length ? [{ changes, index, status: 'changed' }] : []
  })
  // Stable, so a removed item comes before the one that took its place.
  // oxlint-disable-next-line unicorn/no-array-sort -- the published types target ES2022
  return [...removed, ...others].sort((a, b) => a.index - b.index)
}

const diffValue = (
  field: DataField,
  before: unknown,
  after: unknown,
  label: string,
  path: string,
  context: DiffContext,
  insideLocalized: boolean,
): FieldChange[] => {
  if (field.type === 'group') {
    return diffFields(
      field.fields ?? [],
      asObject(before),
      asObject(after),
      path,
      `${label} › `,
      context,
      insideLocalized,
    )
  }
  if (field.type === 'array' || field.type === 'blocks') {
    const items = diffRows(field, before, after, path, context, insideLocalized)
    return items.length ? [{ items, kind: 'array', label, path }] : []
  }
  if (isImageField(field)) {
    return imageKey(toImageValue(before)) === imageKey(toImageValue(after))
      ? []
      : [{ after: toImageValue(after), before: toImageValue(before), kind: 'image', label, path }]
  }
  if (isReferenceField(field)) {
    // By id: two documents may share a title, and one document's title may change.
    return referenceKey(field, before) === referenceKey(field, after)
      ? []
      : [
          {
            after: referenceText(field, after, context.documentTitle),
            before: referenceText(field, before, context.documentTitle),
            kind: 'value',
            label,
            path,
          },
        ]
  }
  if (field.type === 'richText' || TEXT_TYPES.has(field.type)) {
    const [from, to] =
      field.type === 'richText'
        ? [richTextPlain(before), richTextPlain(after)]
        : [asText(before), asText(after)]
    return from === to ? [] : [{ after: to, before: from, kind: 'text', label, path }]
  }
  const [from, to] = [asDisplayValue(field, before, context), asDisplayValue(field, after, context)]
  return from === to ? [] : [{ after: to, before: from, kind: 'value', label, path }]
}

/** Field-by-field changes; with locale codes in `context`, localized fields compare per locale. */
const diffFields = (
  fields: readonly FieldShape[],
  before: JsonObject,
  after: JsonObject,
  path: string,
  labelPrefix: string,
  context: DiffContext,
  insideLocalized: boolean,
): FieldChange[] => {
  const changes: FieldChange[] = []
  for (const field of dataFields(fields)) {
    const label = labelPrefix + labelOf(field, context.language)
    const fieldPath = `${path}.${field.name}`
    if (context.codes.length > 0 && field.localized && !insideLocalized) {
      const beforeValue = before[field.name]
      const afterValue = after[field.name]
      const beforeByLocale = isLocaleObject(beforeValue, context.codes, field) ? beforeValue : {}
      const afterByLocale = isLocaleObject(afterValue, context.codes, field) ? afterValue : {}
      for (const code of context.codes) {
        changes.push(
          ...diffValue(
            field,
            beforeByLocale[code],
            afterByLocale[code],
            `${label} (${code})`,
            `${fieldPath}.${code}`,
            context,
            true,
          ),
        )
      }
    } else {
      changes.push(
        ...diffValue(
          field,
          before[field.name],
          after[field.name],
          label,
          fieldPath,
          context,
          insideLocalized,
        ),
      )
    }
  }
  return changes
}

export type DiffOptions = {
  documentTitle?: DocumentTitle
  language: LabelLanguage
  locale?: string
  localization: Localization
  t: GitPagesT
}

/**
 * Changes from `before` to `after` (stored, all locales). With `options.locale`, both are read in
 * that locale (no fallback) and labels carry no locale; without, localized fields compare per
 * locale, labelled `Heading (es)`. A change of the sections' order is a last entry `Section order`. `t` and `language` word
 * the labels and values. A changed `relationship` or `upload` shows `documentTitle`, else the id.
 */
export const diffPage = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  before: StoredContent,
  after: StoredContent,
  options: DiffOptions,
): SectionDiff[] => {
  const { documentTitle = () => undefined, language, localization, locale, t } = options
  const read = (fields: readonly FieldShape[], value: unknown): JsonObject =>
    locale && localization
      ? flattenData(fields, asObject(value), {
          locale,
          localization: { ...localization, fallback: false },
        })
      : asObject(value)
  const context: DiffContext = {
    codes: locale ? [] : localeCodes(localization),
    documentTitle,
    language,
    t,
  }
  const diffs: SectionDiff[] = []
  for (const { id, type } of page.sections) {
    const definition = sections.find((section) => section.slug === type)
    if (!definition) {
      continue
    }
    const changes = diffFields(
      definition.fields,
      read(definition.fields, before.sections[id]),
      read(definition.fields, after.sections[id]),
      `sections.${id}`,
      '',
      context,
      false,
    )
    if (changes.length) {
      diffs.push({ id, changes, label: definition.label })
    }
  }
  const seoFields = seoFieldsOf(page)
  const seoChanges =
    seoFields.length === 0
      ? []
      : diffFields(
          seoFields,
          read(seoFields, before.seo),
          read(seoFields, after.seo),
          'seo',
          '',
          context,
          false,
        )
  if (seoChanges.length) {
    diffs.push({ id: 'seo', changes: seoChanges, label: t('seo') })
  }
  diffs.push(...diffOrder(page, sections, before, after, t))
  return diffs
}

/** The documents whose titles `diffPage` shows for the same arguments. */
export const changedReferences = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  before: StoredContent,
  after: StoredContent,
  options: Omit<DiffOptions, 'documentTitle'>,
): References => {
  const { add, references } = createReferenceCollector()
  const documentTitle: DocumentTitle = (reference) => {
    add(reference)
    return undefined
  }
  diffPage(page, sections, before, after, { ...options, documentTitle })
  return references
}

/** The labels of a page's sections in their shown order; sections with the same label add their id. */
const orderText = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  stored: StoredContent,
): string => {
  const labels = new Map(
    page.sections.map(({ id, type }) => [
      id,
      sections.find(({ slug }) => slug === type)?.label ?? id,
    ]),
  )
  const all = [...labels.values()]
  return shownOrder(page, stored.order)
    .map((id) => {
      const label = labels.get(id) ?? id
      return all.filter((other) => other === label).length > 1 ? `${label} (${id})` : label
    })
    .join(', ')
}

const diffOrder = (
  page: SiteDocument,
  sections: readonly SectionShape[],
  before: StoredContent,
  after: StoredContent,
  t: GitPagesT,
): SectionDiff[] =>
  sameOrder(shownOrder(page, before.order), shownOrder(page, after.order))
    ? []
    : [
        {
          // Not a valid section id, so it never is one's.
          id: '_order',
          changes: [
            {
              after: orderText(page, sections, after),
              before: orderText(page, sections, before),
              kind: 'value',
              label: t('sectionOrder'),
              path: 'order',
            },
          ],
          label: t('sectionOrder'),
        },
      ]

export const changeSummary = (diffs: SectionDiff[]): string =>
  diffs
    .map(({ changes, label }) => {
      const parts = changes.map((change) => {
        if (change.kind !== 'array') {
          return change.label.toLowerCase()
        }
        const count = change.items.length
        return `${count} ${count === 1 ? 'item' : 'items'} changed`
      })
      return `${label}: ${parts.join(', ')}`
    })
    .join(' · ')

// Plain O(n·m) LCS table; past this many cells, show the whole values instead.
const MAX_LCS_CELLS = 1e6

export const wordDiff = (before: string, after: string): WordPart[] => {
  const from = before.split(/(\s+)/).filter(Boolean)
  const to = after.split(/(\s+)/).filter(Boolean)
  if (from.length * to.length > MAX_LCS_CELLS) {
    return [
      { op: 'del', text: before },
      { op: 'add', text: after },
    ]
  }
  const lengths: number[][] = Array.from({ length: from.length + 1 }, () =>
    Array.from({ length: to.length + 1 }, () => 0),
  )
  const at = (row: number, column: number): number => lengths[row]?.[column] ?? 0
  for (let row = from.length - 1; row >= 0; row--) {
    for (let column = to.length - 1; column >= 0; column--) {
      const cells = lengths[row]
      if (cells) {
        cells[column] =
          from[row] === to[column]
            ? at(row + 1, column + 1) + 1
            : Math.max(at(row + 1, column), at(row, column + 1))
      }
    }
  }
  const parts: WordPart[] = []
  let row = 0
  let column = 0
  while (row < from.length || column < to.length) {
    const fromWord = from[row]
    const toWord = to[column]
    if (fromWord !== undefined && toWord !== undefined && fromWord === toWord) {
      parts.push({ op: 'same', text: fromWord })
      row++
      column++
    } else if (
      fromWord !== undefined &&
      (toWord === undefined || at(row + 1, column) >= at(row, column + 1))
    ) {
      parts.push({ op: 'del', text: fromWord })
      row++
    } else if (toWord !== undefined) {
      parts.push({ op: 'add', text: toWord })
      column++
    }
  }
  return parts
}
