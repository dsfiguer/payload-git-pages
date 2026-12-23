'use client'

import { ChevronIcon, MoreIcon, Popup, PopupList, useTranslation } from '@payloadcms/ui'
import React from 'react'

/**
 * Move Up and Move Down, as on Payload's array rows. Dragging alone is not enough: an open
 * section is tall, and only changes places once its middle passes another one's.
 */
export function SectionMoveMenu({
  count,
  index,
  label,
  onMove,
}: {
  /** How many sections can be moved. */
  count: number
  /** This section's place among them. */
  index: number
  /** Names the menu's button. */
  label: string
  onMove: (from: number, to: number) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <Popup
      button={
        <>
          <MoreIcon />
          <span className="pb-visually-hidden">{label}</span>
        </>
      }
      buttonClassName="array-actions__button"
      className="array-actions"
      horizontalAlign="center"
      render={({ close }) => {
        const move = (to: number) => (): void => {
          onMove(index, to)
          close()
        }
        return (
          <PopupList.ButtonGroup buttonSize="small">
            {index > 0 && (
              <PopupList.Button className="array-actions__action" onClick={move(index - 1)}>
                <ChevronIcon direction="up" />
                {t('general:moveUp')}
              </PopupList.Button>
            )}
            {index < count - 1 && (
              <PopupList.Button className="array-actions__action" onClick={move(index + 1)}>
                <ChevronIcon />
                {t('general:moveDown')}
              </PopupList.Button>
            )}
          </PopupList.ButtonGroup>
        )
      }}
      size="medium"
    />
  )
}
