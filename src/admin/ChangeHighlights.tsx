'use client'

import React, { useMemo } from 'react'

import { changedFields } from '../shared/changedFields.js'
import type { FieldShape, SectionShape } from '../shared/fields.js'
import { flattenData } from '../shared/locales.js'
import { asObject, type JsonObject } from '../shared/objects.js'
import { seoFields } from '../shared/seo.js'
import type { SiteDocument, StoredContent } from '../types.js'
import { useLocalization } from './clientSections.js'
import { useT } from './editorText.js'

/** The page as published, read in one language, without the other languages' values. */
const useOneLanguage = (
  page: SiteDocument,
  shapes: readonly SectionShape[],
  stored: null | StoredContent,
  locale: null | string,
): null | StoredContent => {
  const localization = useLocalization()
  return useMemo(() => {
    if (!stored || !locale || !localization) {
      return stored
    }
    const read = (fields: readonly FieldShape[], value: unknown): JsonObject =>
      flattenData(fields, asObject(value), {
        locale,
        localization: { ...localization, fallback: false },
      })
    const sections: StoredContent['sections'] = {}
    for (const { id, type } of page.sections) {
      const shape = shapes.find(({ slug }) => slug === type)
      sections[id] = shape ? read(shape.fields, stored.sections[id]) : {}
    }
    const out = { sections, ...(stored.order ? { order: stored.order } : {}) }
    return page.kind === 'page' ? { ...out, seo: read(seoFields, stored.seo) } : out
  }, [locale, localization, page, shapes, stored])
}

// Payload puts `field-<path>` on a field's wrapper or on the input inside it, and rich text has
// `data-field-path`. The second selector picks the innermost wrapper around such an input.
const fieldSelectors = (path: string): string[] => {
  const id = `[id="field-${path.replaceAll('.', '__')}"]`
  return [
    `.field-type${id}`,
    `.field-type:has(${id}:not(.field-type)):not(:has(.field-type ${id}))`,
    `[data-field-path="${path}"]`,
  ]
}

const rowSelector = (path: string): string => {
  const parts = path.split('.')
  const index = parts.pop()
  return `[id="${parts.join('-')}-row-${index}"]`
}

// Only this row's own header: a row can hold lists with rows of their own.
const rowHeader = (path: string): string =>
  `${rowSelector(path)} > .collapsible > .collapsible__toggle-wrap .collapsible__header-wrap`

const sectionHeader = (id: string): string =>
  `[data-section-panel="${id}"] > .collapsible > .collapsible__toggle-wrap .collapsible__header-wrap`

const scoped = (selectors: string[]): string =>
  selectors.map((selector) => `.git-pages-editor ${selector}`).join(',\n')

/**
 * Tints the fields that differ from the published page, and labels the sections that changed or
 * moved. A
 * style sheet, because Payload renders the fields and they come and go with rows and sections.
 */
export function ChangeHighlights({
  locale,
  order,
  page,
  published,
  sectionShapes,
  values,
}: {
  locale: null | string
  /** The section ids as the editor shows them. */
  order: string[]
  page: SiteDocument
  /** The live page, every language; null when it was never published. */
  published: null | StoredContent
  sectionShapes: readonly SectionShape[]
  /** This language's form values. */
  values: StoredContent
}): null | React.JSX.Element {
  const t = useT()
  const before = useOneLanguage(page, sectionShapes, published, locale)
  const changes = useMemo(
    () => before && changedFields(page, sectionShapes, before, { ...values, order }),
    [before, order, page, sectionShapes, values],
  )
  if (!changes || changes.sections.length + changes.moved.length === 0) {
    return null
  }
  const targets = [...changes.fields.flatMap(fieldSelectors), ...changes.rows.map(rowSelector)]
  const badge = (header: string, words: string[]): string =>
    `${scoped([`${header}::after`])} {
  background: var(--theme-warning-200);
  border-radius: var(--style-radius-s);
  content: ${JSON.stringify(words.join(' · '))};
  margin-inline-start: 8px;
  padding: 0 6px;
  white-space: nowrap;
}`
  const css = [
    targets.length > 0 &&
      `${scoped(targets)} {
  background: var(--theme-warning-100);
  border-radius: var(--style-radius-s);
  box-shadow: 0 0 0 4px var(--theme-warning-100), -7px 0 0 4px var(--theme-warning-500);
}`,
    ...page.sections.map(({ id }) => {
      const moved = changes.moved.find((entry) => entry.id === id)
      const words = [
        ...(changes.sections.includes(id) ? [t('changedBadge')] : []),
        ...(moved ? [t('movedBadge', { n: moved.was })] : []),
      ]
      return words.length > 0 && badge(sectionHeader(id), words)
    }),
    ...changes.movedRows.map(({ path, was }) => badge(rowHeader(path), [t('movedBadge', { n: was })])),
    changes.sections.includes('seo') &&
      `.git-pages-editor .pb-tabs [role='tab'][id$='-tab-seo']::after {
  color: var(--theme-warning-500);
  content: ' \\25CF';
}`,
  ]
  return (
    <>
      <p className="pb-changes-key">{t('changedKey')}</p>
      <style>{css.filter(Boolean).join('\n')}</style>
    </>
  )
}
