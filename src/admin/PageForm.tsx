'use client'

import { Collapsible } from '@payloadcms/ui'
// The main entry exports these two only since Payload 3.82.
import { DraggableSortable } from '@payloadcms/ui/elements/DraggableSortable'
import { DraggableSortableItem } from '@payloadcms/ui/elements/DraggableSortable/DraggableSortableItem'
import React, { useId, useRef, useState } from 'react'

import type { SectionShape } from '../shared/fields.js'
import { moveInOrder } from '../shared/order.js'
import { sectionSummary } from '../shared/summary.js'
import type { SiteDocument, StoredContent } from '../types.js'
import { groupFields, usePageFields } from './clientSections.js'
import { useT } from './editorText.js'
import { PageFields } from './payloadAdapter.js'
import { SectionMoveMenu } from './SectionMoveMenu.js'

export type EditorTab = 'content' | 'seo'

type DragHandleProps = NonNullable<React.ComponentProps<typeof Collapsible>['dragHandleProps']>

const TABS: readonly EditorTab[] = ['content', 'seo']

/**
 * The Content and SEO tabs: a collapsible per section, headed by its summary, then SEO. A global,
 * and a page whose SEO is not offered, has the sections only, with no tabs. Fields appear once
 * offered and then stay mounted, hidden while not offered, so nothing typed in them is lost.
 * Sections are moved by a drag handle, which also takes the up and down arrow keys, or a menu.
 */
export function PageForm({
  changes,
  editable,
  hiddenIds,
  notice,
  onReorder,
  open,
  page,
  readOnly,
  reorderable,
  sections,
  sectionShapes,
  seoOffered,
  setOpen,
  setTab,
  tab,
  values,
}: {
  /** The key and styles for fields that differ from the published page. */
  changes: React.ReactNode
  /** Whether fields are offered at all. */
  editable: boolean
  /** Sections not offered. */
  hiddenIds: ReadonlySet<string>
  /** Shown above the fields. */
  notice: React.ReactNode
  /** Gets every section id in the new order. */
  onReorder: (order: string[]) => void
  /** Expanded sections by id. */
  open: Record<string, boolean>
  page: SiteDocument
  /** The user cannot save: nothing in the fields can be changed. */
  readOnly: boolean
  /** Whether the sections can be moved now. */
  reorderable: boolean
  /** The page's sections in the order shown. */
  sections: SiteDocument['sections']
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
  const offeredIds = editable ? sections.flatMap(({ id }) => (hiddenIds.has(id) ? [] : [id])) : []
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

  const movable = reorderable && offeredIds.length > 1
  const moveSection = (from: number, to: number): void => {
    // Not while a save runs: it would end by marking the page unchanged.
    if (movable && from !== to) {
      const order = sections.map(({ id }) => id)
      onReorder(moveInOrder(order, offeredIds, from, to))
    }
  }

  /**
   * Payload's drag handle with a name, moving `id` with the arrow keys. dnd-kit's own keyboard
   * drag stops at every array and blocks field inside an open section.
   */
  const dragHandle = (
    id: string,
    label: string,
    { attributes, listeners }: Pick<DragHandleProps, 'attributes' | 'listeners'>,
  ): DragHandleProps => {
    const named = {
      ...attributes,
      'aria-describedby': undefined,
      'aria-keyshortcuts': 'ArrowUp ArrowDown',
      'aria-label': label,
      'aria-roledescription': undefined,
    }
    const onKeyDown = (event: React.KeyboardEvent): void => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
      if (step === undefined) {
        return
      }
      event.preventDefault()
      const from = offeredIds.indexOf(id)
      const to = from + step
      if (to >= 0 && to < offeredIds.length) {
        moveSection(from, to)
      }
    }
    return { id, attributes: named, listeners: { ...listeners, onKeyDown } }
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
          {changes}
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
            <DraggableSortable
              ids={offeredIds}
              onDragEnd={({ event, moveFromIndex }) => {
                // Array and blocks fields in a section are drop areas here too: take the nearest
                // section, not the nearest area.
                const target = event.collisions?.find(({ id }) => offeredIds.includes(String(id)))
                if (target) {
                  moveSection(moveFromIndex, offeredIds.indexOf(String(target.id)))
                }
              }}
            >
              {sections.map(({ id, type }, index) => {
                const shape = sectionShapes.find(({ slug }) => slug === type)
                if (!shape || !mounted.ids.has(id)) {
                  return null
                }
                const summary = sectionSummary(shape, values.sections[id] ?? {})
                const heading = `${index + 1} · ${shape.label}${summary ? ` · ${summary}` : ''}`
                return (
                  <DraggableSortableItem
                    disabled={!movable || !offeredIds.includes(id)}
                    id={id}
                    key={id}
                  >
                    {({ attributes, isDragging, listeners, setNodeRef, transform, transition }) => (
                      <div
                        data-section-panel={id}
                        hidden={!offeredIds.includes(id)}
                        ref={setNodeRef}
                        style={{
                          marginBottom: 'var(--base)',
                          // Clear the sticky header when scrolled to from the preview.
                          scrollMarginTop: 'calc(var(--base) * 5)',
                          transform,
                          transition,
                          zIndex: isDragging ? 1 : undefined,
                        }}
                      >
                        <Collapsible
                          actions={
                            movable ? (
                              <SectionMoveMenu
                                count={offeredIds.length}
                                index={offeredIds.indexOf(id)}
                                label={t('moveSection', { section: heading })}
                                onMove={moveSection}
                              />
                            ) : undefined
                          }
                          dragHandleProps={
                            movable
                              ? dragHandle(id, t('moveSection', { section: heading }), {
                                  attributes,
                                  listeners,
                                })
                              : undefined
                          }
                          header={<span>{heading}</span>}
                          isCollapsed={!open[id]}
                          onToggle={(collapsed) =>
                            setOpen((current) => ({ ...current, [id]: !collapsed }))
                          }
                        >
                          <PageFields
                            fields={groupFields(clientFields.sections, id)}
                            pageSlug={page.slug}
                            path={`sections.${id}`}
                            readOnly={readOnly}
                          />
                        </Collapsible>
                      </div>
                    )}
                  </DraggableSortableItem>
                )
              })}
            </DraggableSortable>
          </div>

          {mounted.seo && (
            <div
              aria-labelledby={tabbed ? `${idPrefix}-tab-seo` : undefined}
              hidden={shownTab !== 'seo'}
              id={`${idPrefix}-panel-seo`}
              role={tabbed ? 'tabpanel' : undefined}
            >
              <PageFields
                fields={clientFields.seo}
                pageSlug={page.slug}
                path="seo"
                readOnly={readOnly}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
