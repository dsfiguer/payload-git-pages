'use client'

/* oxlint-disable next/no-img-element -- the images come from the plugin's media route, not a path next/image can optimize */

import { ChevronIcon, FieldDiffContainer, FieldDiffLabel, useTranslation } from '@payloadcms/ui'
import React, { createContext, use, useState } from 'react'

import {
  type FieldChange,
  type ItemChange,
  type SectionDiff,
  type WordPart,
  wordDiff,
} from '../shared/diff.js'
import type { ImageValue } from '../types.js'
import { useT } from './editorText.js'
import { useMediaUrl } from './media.js'

/** Turns an image's stored `src` into the admin's URL for it. */
const MediaUrlContext = createContext<(src: string) => string>((src) => src)

/** The word for a list item's status; a moved item also names its old place. */
const statusKey = ({ from, status }: ItemChange) => {
  if (status === 'added') {
    return 'diffAdded'
  }
  if (status === 'removed') {
    return 'diffRemoved'
  }
  if (from === undefined) {
    return 'diffChanged'
  }
  return status === 'moved' ? 'diffMoved' : 'diffMovedChanged'
}

const countChanges = (changes: FieldChange[]): number =>
  changes.reduce(
    (total, change) =>
      total +
      (change.kind === 'array'
        ? change.items.reduce((sum, item) => sum + Math.max(1, countChanges(item.changes)), 0)
        : 1),
    0,
  )

/**
 * Payload's version diff markup (`.render-field-diffs`, `.diff-collapser`, `.field-diff-container`,
 * `.html-diff`): the old value on the left, the new one on the right, each section collapsible.
 */
export function DiffView({
  diffs,
  mediaPublicPath,
}: {
  diffs: SectionDiff[]
  mediaPublicPath: string
}): React.JSX.Element {
  const t = useT()
  const mediaUrl = useMediaUrl(mediaPublicPath)
  if (diffs.length === 0) {
    return <p className="pb-diff__empty">{t('noDifferences')}</p>
  }
  return (
    <MediaUrlContext value={mediaUrl}>
      <div className="render-field-diffs pb-diff">
        {diffs.map((diff) => (
          <div className="render-field-diffs__field" key={diff.id}>
            <Collapser changeCount={countChanges(diff.changes)} label={diff.label}>
              <Changes changes={diff.changes} nestingLevel={1} />
            </Collapser>
          </div>
        ))}
      </div>
    </MediaUrlContext>
  )
}

function Collapser({
  changeCount,
  children,
  hideGutter = false,
  label,
}: {
  changeCount: number
  children: React.ReactNode
  /** Payload hides the gutter of an array row, so its fields keep the array's nesting level. */
  hideGutter?: boolean
  label: string
}): React.JSX.Element {
  const { t } = useTranslation()
  const [collapsed, setCollapsed] = useState(false)
  return (
    <div className="diff-collapser">
      <FieldDiffLabel>
        <button
          aria-expanded={!collapsed}
          className="diff-collapser__toggle-button"
          onClick={() => setCollapsed(!collapsed)}
          type="button"
        >
          <span className="diff-collapser__label">{label}</span>
          <ChevronIcon direction={collapsed ? 'right' : 'down'} size="small" />
        </button>
        {collapsed && changeCount > 0 && (
          <span className="diff-collapser__field-change-count">
            {t('version:changedFieldsCount', { count: changeCount })}
          </span>
        )}
      </FieldDiffLabel>
      <div
        className={[
          'diff-collapser__content',
          collapsed && 'diff-collapser__content--is-collapsed',
          hideGutter && 'diff-collapser__content--hide-gutter',
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
    </div>
  )
}

/** One side of a text diff: unchanged words plus the words only this side has, highlighted. */
function TextSide({ parts, side }: { parts: WordPart[]; side: 'new' | 'old' }) {
  return (
    <div className={`html-diff__diff-${side} html-diff`}>
      <p>
        {parts.map((part, index) =>
          part.op === 'same' ? (
            // The parts of one diff never reorder, so their position is a stable key.
            // oxlint-disable-next-line react/no-array-index-key
            <span key={index}>{part.text}</span>
          ) : (
            <span
              data-match-type={part.op === 'add' ? 'create' : 'delete'}
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
            >
              {part.text}
            </span>
          ),
        )}
      </p>
    </div>
  )
}

function DiffImage({ value }: { value: ImageValue | null }) {
  const t = useT()
  const mediaUrl = use(MediaUrlContext)
  return value ? (
    <img alt={value.alt} className="pb-diff__image" src={mediaUrl(value.src)} />
  ) : (
    <span className="html-diff-no-value">{t('noImage')}</span>
  )
}

function FieldDiff({ change, nestingLevel }: { change: FieldChange; nestingLevel: number }) {
  const t = useT()
  const { i18n } = useTranslation()
  if (change.kind === 'array') {
    return (
      <Collapser changeCount={countChanges([change])} label={change.label}>
        <div className="render-field-diffs">
          {change.items.map((item) => (
            // A removed item's place is in the old list, so another item may have it too.
            <div
              className="render-field-diffs__field"
              key={`${item.status}:${item.index}`}
            >
              <Collapser
                changeCount={countChanges(item.changes)}
                hideGutter
                label={t('diffItem', {
                  n: item.index + 1,
                  status: t(statusKey(item), { n: (item.from ?? 0) + 1 }),
                })}
              >
                <Changes changes={item.changes} nestingLevel={nestingLevel + 1} />
              </Collapser>
            </div>
          ))}
        </div>
      </Collapser>
    )
  }
  const sides =
    change.kind === 'image'
      ? { From: <DiffImage value={change.before} />, To: <DiffImage value={change.after} /> }
      : textSides(
          change.kind === 'text' ? wordDiff(change.before, change.after) : valueParts(change),
        )
  return (
    <FieldDiffContainer
      className={change.kind === 'image' ? undefined : 'text-diff'}
      From={sides.From}
      i18n={i18n}
      label={{ label: change.label }}
      nestingLevel={nestingLevel}
      To={sides.To}
    />
  )
}

const valueParts = (change: { after: string; before: string }): WordPart[] => [
  { op: 'del', text: change.before },
  { op: 'add', text: change.after },
]

const textSides = (parts: WordPart[]) => ({
  From: <TextSide parts={parts.filter((part) => part.op !== 'add')} side="old" />,
  To: <TextSide parts={parts.filter((part) => part.op !== 'del')} side="new" />,
})

function Changes({ changes, nestingLevel }: { changes: FieldChange[]; nestingLevel: number }) {
  return (
    <div className="render-field-diffs">
      {changes.map((change) => (
        <div className="render-field-diffs__field" key={change.path}>
          <FieldDiff change={change} nestingLevel={nestingLevel} />
        </div>
      ))}
    </div>
  )
}
