'use client'

import { Collapsible } from '@payloadcms/ui'
import React, { useId, useRef, useState } from 'react'

import type { SectionShape } from '../shared/fields.js'
import { sectionSummary } from '../shared/summary.js'
import type { SiteDocument, StoredContent } from '../types.js'
import { groupFields, usePageFields } from './clientSections.js'
import { useT } from './editorText.js'
import { PageFields } from './payloadAdapter.js'

export type EditorTab = 'content' | 'seo'

const TABS: readonly EditorTab[] = ['content', 'seo']

/**
 * The Content and SEO tabs: a collapsible per section, headed by its summary, then SEO. A global,
 * and a page whose SEO is not offered, has the sections only, with no tabs. Fields appear once
 * offered and then stay mounted, hidden while not offered, so nothing typed in them is lost.
 */
export function PageForm({
  editable,
  hiddenIds,
  notice,
  open,
  page,
  sectionShapes,
  seoOffered,
  setOpen,
  setTab,
  tab,
  values,
}: {
  /** Whether fields are offered at all. */
  editable: boolean
  /** Sections not offered. */
  hiddenIds: ReadonlySet<string>
  /** Shown above the fields. */
  notice: React.ReactNode
  /** Expanded sections by id. */
  open: Record<string, boolean>
  page: SiteDocument
  sectionShapes: SectionShape[]
  /** Whether a page's SEO fields are offered. */
  seoOffered: boolean
  setOpen: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  setTab: (tab: EditorTab) => void
  tab: EditorTab
  /** This locale's form values, for the summaries. */
  values: StoredContent
}): React.JSX.Element {
  const t = useT()
  const idPrefix = useId()
  const clientFields = usePageFields(page.slug)
  const tabbed = page.kind === 'page' && seoOffered
  const shownTab = tabbed ? tab : 'content'
  const tabList = useRef<HTMLDivElement>(null)
  const offeredIds = editable
    ? page.sections.flatMap(({ id }) => (hiddenIds.has(id) ? [] : [id]))
    : []
  const [mounted, setMounted] = useState<{
    form: boolean
    ids: ReadonlySet<string>
    seo: boolean
  }>(() => ({ form: editable, ids: new Set(offeredIds), seo: tabbed }))
  if (
    (editable && !mounted.form) ||
    (tabbed && !mounted.seo) ||
    offeredIds.some((id) => !mounted.ids.has(id))
  ) {
    setMounted({
      form: true,
      ids: new Set([...mounted.ids, ...offeredIds]),
      seo: mounted.seo || tabbed,
    })
  }

  const moveTab = (event: React.KeyboardEvent): void => {
    // With a modifier the key is the browser's, such as Alt+Left for Back.
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return
    }
    const last = TABS.length - 1
    const current = TABS.indexOf(tab)
    const targets: Record<string, number> = {
      ArrowLeft: current === 0 ? last : current - 1,
      ArrowRight: current === last ? 0 : current + 1,
      End: last,
      Home: 0,
    }
    const target = targets[event.key]
    const name = target === undefined ? undefined : TABS[target]
    if (target === undefined || name === undefined) {
      return
    }
    event.preventDefault()
    setTab(name)
    tabList.current?.querySelectorAll('button')[target]?.focus()
  }

  return (
    <div className="git-pages-editor">
      {notice}
      {mounted.form && (
        <div hidden={!editable}>
          {tabbed && (
            <div className="pb-tabs" ref={tabList} role="tablist">
              {TABS.map((name) => (
                <button
                  aria-controls={`${idPrefix}-panel-${name}`}
                  aria-selected={tab === name}
                  id={`${idPrefix}-tab-${name}`}
                  key={name}
                  onClick={() => setTab(name)}
                  onKeyDown={moveTab}
                  role="tab"
                  tabIndex={tab === name ? 0 : -1}
                  type="button"
                >
                  {t(name)}
                </button>
              ))}
            </div>
          )}

          {/* Hidden, not unmounted, so collapsible state survives tab switches. */}
          <div
            aria-labelledby={tabbed ? `${idPrefix}-tab-content` : undefined}
            hidden={shownTab !== 'content'}
            id={`${idPrefix}-panel-content`}
            role={tabbed ? 'tabpanel' : undefined}
          >
            {page.sections.map(({ id, type }, index) => {
              const shape = sectionShapes.find(({ slug }) => slug === type)
              if (!shape || !mounted.ids.has(id)) {
                return null
              }
              const summary = sectionSummary(shape, values.sections[id] ?? {})
              return (
                <div
                  data-section-panel={id}
                  hidden={!offeredIds.includes(id)}
                  key={id}
                  // Clear the sticky header when scrolled to from the preview.
                  style={{ marginBottom: 'var(--base)', scrollMarginTop: 'calc(var(--base) * 5)' }}
                >
                  <Collapsible
                    header={
                      <span>{`${index + 1} · ${shape.label}${summary ? ` · ${summary}` : ''}`}</span>
                    }
                    isCollapsed={!open[id]}
                    onToggle={(collapsed) =>
                      setOpen((current) => ({ ...current, [id]: !collapsed }))
                    }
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

          {mounted.seo && (
            <div
              aria-labelledby={tabbed ? `${idPrefix}-tab-seo` : undefined}
              hidden={shownTab !== 'seo'}
              id={`${idPrefix}-panel-seo`}
              role={tabbed ? 'tabpanel' : undefined}
            >
              <PageFields fields={clientFields.seo} pageSlug={page.slug} path="seo" />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
