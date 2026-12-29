import type React from 'react'

/**
 * A tab's `onKeyDown`: the arrow keys, Home and End select another tab of its list and focus it.
 * `names` are the tabs in their shown order.
 */
export const moveBetweenTabs = <Name extends string>(
  event: React.KeyboardEvent<HTMLElement>,
  names: readonly Name[],
  selected: Name,
  select: (name: Name) => void,
): void => {
  // With a modifier the key is the browser's, such as Alt+Left for Back.
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
    return
  }
  const last = names.length - 1
  const current = names.indexOf(selected)
  const targets: Record<string, number> = {
    ArrowLeft: current === 0 ? last : current - 1,
    ArrowRight: current === last ? 0 : current + 1,
    End: last,
    Home: 0,
  }
  const target = targets[event.key]
  const name = target === undefined ? undefined : names[target]
  if (target === undefined || name === undefined) {
    return
  }
  event.preventDefault()
  select(name)
  event.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="tab"]')[target]?.focus()
}
