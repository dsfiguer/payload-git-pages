'use client'

/* oxlint-disable next/no-img-element -- the images come from the plugin's media route, not a path next/image can optimize */

import React from 'react'

import { type FieldChange, type SectionDiff, type WordPart, wordDiff } from '../shared/diff.js'
import type { ImageValue } from '../types.js'
import { useT } from './editorText.js'

const DIFF_STATUS = { added: 'diffAdded', changed: 'diffChanged', removed: 'diffRemoved' } as const

export function DiffView({ diffs }: { diffs: SectionDiff[] }): React.JSX.Element {
  const t = useT()
  if (diffs.length === 0) {
    return <p className="pb-empty">{t('noDifferences')}</p>
  }
  return (
    <div className="pb-diff">
      {diffs.map((diff) => (
        <section className="pb-diff__section" key={diff.id}>
          <h3>{diff.label}</h3>
          <Changes changes={diff.changes} />
        </section>
      ))}
    </div>
  )
}

function DiffWord({ part }: { part: WordPart }): React.JSX.Element {
  if (part.op === 'del') {
    return <del>{part.text}</del>
  }
  return part.op === 'add' ? <ins>{part.text}</ins> : <span>{part.text}</span>
}

function Thumbnail({ value }: { value: ImageValue | null }) {
  const t = useT()
  return value ? (
    <img alt={value.alt} src={value.src} />
  ) : (
    <span className="pb-diff__none">{t('noImage')}</span>
  )
}

function Changes({ changes }: { changes: FieldChange[] }) {
  const t = useT()
  return (
    <>
      {changes.map((change) => (
        <div className="pb-diff__field" key={change.path}>
          <h4>{change.label}</h4>
          {change.kind === 'text' && (
            <p className="pb-diff__text">
              {wordDiff(change.before, change.after).map((part, index) => (
                // The parts of one diff never reorder, so their position is a stable key.
                // oxlint-disable-next-line react/no-array-index-key
                <DiffWord key={index} part={part} />
              ))}
            </p>
          )}
          {change.kind === 'value' && (
            <p className="pb-diff__text">
              <del>{change.before}</del> <ins>{change.after}</ins>
            </p>
          )}
          {change.kind === 'image' && (
            <div className="pb-diff__images">
              <Thumbnail value={change.before} />
              <span aria-hidden>→</span>
              <Thumbnail value={change.after} />
            </div>
          )}
          {change.kind === 'array' &&
            change.items.map((item) => (
              <div className="pb-diff__item" key={item.index}>
                <h5>{t('diffItem', { n: item.index + 1, status: t(DIFF_STATUS[item.status]) })}</h5>
                <Changes changes={item.changes} />
              </div>
            ))}
        </div>
      ))}
    </>
  )
}
