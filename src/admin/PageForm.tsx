'use client'

import { Collapsible } from '@payloadcms/ui'
import React, { useId } from 'react'

import type { SectionShape } from '../shared/fields.js'
import { sectionSummary } from '../shared/summary.js'
import type { SiteDocument, StoredContent } from '../types.js'
import { groupFields, usePageFields } from './clientSections.js'
import { useT } from './editorText.js'
import { PageFields } from './payloadAdapter.js'

export type EditorTab = 'content' | 'seo'

const TABS: readonly EditorTab[] = ['content', 'seo']

/**
 * The Content and SEO tabs: a collapsible per section, headed by its summary, then SEO. A global
 * has the sections only, with no tabs.
 */
export function PageForm({
  open,
  page,
  sectionShapes,
  setOpen,
  setTab,
  tab,
  values,
}: {
  /** Expanded sections by id. */
  open: Record<string, boolean>
  page: SiteDocument
  sectionShapes: SectionShape[]
  setOpen: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  setTab: (tab: EditorTab) => void
  tab: EditorTab
  /** This locale's form values, for the summaries. */
  values: StoredContent
}): React.JSX.Element {
  const t = useT()
  const idPrefix = useId()
  const clientFields = usePageFields(page.slug)
  const isPage = page.kind === 'page'
  return (
    <div className="git-pages-editor">
      {isPage && (
        <div className="pb-tabs" role="tablist">
          {TABS.map((name) => (
            <button
              aria-controls={`${idPrefix}-panel-${name}`}
              aria-selected={tab === name}
              id={`${idPrefix}-tab-${name}`}
              key={name}
              onClick={() => setTab(name)}
              role="tab"
              type="button"
            >
              {t(name)}
            </button>
          ))}
        </div>
      )}

      {/* Hidden, not unmounted, so collapsible state survives tab switches. */}
      <div
        aria-labelledby={isPage ? `${idPrefix}-tab-content` : undefined}
        hidden={tab !== 'content'}
        id={`${idPrefix}-panel-content`}
        role="tabpanel"
      >
        {page.sections.map(({ id, type }, index) => {
          const shape = sectionShapes.find(({ slug }) => slug === type)
          if (!shape) {
            return null
          }
          const summary = sectionSummary(shape, values.sections[id] ?? {})
          return (
            <div
              data-section-panel={id}
              key={id}
              // Clear the sticky header when scrolled to from the preview.
              style={{ marginBottom: 'var(--base)', scrollMarginTop: 'calc(var(--base) * 5)' }}
            >
              <Collapsible
                header={
                  <span>{`${index + 1} · ${shape.label}${summary ? ` · ${summary}` : ''}`}</span>
                }
                isCollapsed={!open[id]}
                onToggle={(collapsed) => setOpen((current) => ({ ...current, [id]: !collapsed }))}
              >
                <PageFields
                  fields={groupFields(clientFields.sections, id)}
                  pageSlug={page.slug}
                  path={`sections.${id}`}
                />
              </Collapsible>
            </div>
          )
        })}
      </div>

      {isPage && (
        <div
          aria-labelledby={`${idPrefix}-tab-seo`}
          hidden={tab !== 'seo'}
          id={`${idPrefix}-panel-seo`}
          role="tabpanel"
        >
          <PageFields fields={clientFields.seo} pageSlug={page.slug} path="seo" />
        </div>
      )}
    </div>
  )
}
