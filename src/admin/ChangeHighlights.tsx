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
    return page.kind === 'page' ? { sections, seo: read(seoFields, stored.seo) } : { sections }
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

const scoped = (selectors: string[]): string =>
  selectors.map((selector) => `.git-pages-editor ${selector}`).join(',\n')

/**
 * Tints the fields that differ from the published page, and labels the sections holding them. A
 * style sheet, because Payload renders the fields and they come and go with rows and sections.
 */
export function ChangeHighlights({
  locale,
  page,
  published,
  sectionShapes,
  values,
}: {
  locale: null | string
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
    () => before && changedFields(page, sectionShapes, before, values),
    [before, page, sectionShapes, values],
  )
  if (!changes || changes.sections.length === 0) {
    return null
  }
  const targets = [...changes.fields.flatMap(fieldSelectors), ...changes.rows.map(rowSelector)]
  const headings = changes.sections
    .filter((id) => id !== 'seo')
    .map(
      (id) =>
        `[data-section-panel="${id}"] > .collapsible > .collapsible__toggle-wrap .collapsible__header-wrap`,
    )
  const badge = JSON.stringify(t('changedBadge'))
  const css = [
    `${scoped(targets)} {
  background: var(--theme-warning-100);
  border-radius: var(--style-radius-s);
  box-shadow: 0 0 0 4px var(--theme-warning-100), -7px 0 0 4px var(--theme-warning-500);
}`,
    headings.length > 0 &&
      `${scoped(headings.map((selector) => `${selector}::after`))} {
  background: var(--theme-warning-200);
  border-radius: var(--style-radius-s);
  content: ${badge};
  margin-inline-start: 8px;
  padding: 0 6px;
}`,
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
