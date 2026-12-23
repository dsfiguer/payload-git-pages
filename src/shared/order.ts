import type { SiteDocument } from '../types.js'

type WithId = { id: string }

export const isOrder = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === 'string')

/**
 * `sections` in `order`. Ids that are not in `sections` are skipped; a section `order` does not
 * name, as one added in code later, goes after the section it follows in code.
 */
export const orderSections = <Section extends WithId>(
  sections: readonly Section[],
  order: readonly string[] | undefined,
): Section[] => {
  const byId = new Map(sections.map((section) => [section.id, section]))
  const ordered = [...new Set(order)].flatMap((id) => byId.get(id) ?? [])
  const named = new Set(ordered)
  sections.forEach((section, index) => {
    if (!named.has(section)) {
      const previous = sections[index - 1]
      ordered.splice(previous ? ordered.indexOf(previous) + 1 : 0, 0, section)
    }
  })
  return ordered
}

type Reorderable = Pick<SiteDocument, 'reorder' | 'sections'>

/** The sections of a page or global in the order it shows them; `stored` is its file's `order`. */
export const shownSections = (
  page: Reorderable,
  stored: readonly string[] | undefined,
): SiteDocument['sections'] =>
  page.reorder === false ? page.sections : orderSections(page.sections, stored)

export const shownOrder = (page: Reorderable, stored: readonly string[] | undefined): string[] =>
  shownSections(page, stored).map(({ id }) => id)

export const sameOrder = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((id, index) => id === second[index])

/**
 * The `order` to store when the editor sends `posted`. The order already shown changes nothing,
 * and the code's order is stored as none, so a later change of it in code still applies.
 */
export const orderToStore = (
  page: Reorderable,
  posted: readonly string[] | undefined,
  stored: string[] | undefined,
): string[] | undefined => {
  if (page.reorder === false || posted === undefined) {
    return stored
  }
  const next = shownOrder(page, posted)
  if (sameOrder(next, shownOrder(page, stored))) {
    return stored
  }
  return sameOrder(next, shownOrder(page, undefined)) ? undefined : next
}

/** `order` after moving one of `movable` to another's place; ids not in `movable` stay put. */
export const moveInOrder = (
  order: readonly string[],
  movable: readonly string[],
  from: number,
  to: number,
): string[] => {
  const moved = [...movable]
  moved.splice(to, 0, ...moved.splice(from, 1))
  const places = new Set(movable)
  return order.map((id) => (places.has(id) ? (moved.shift() ?? id) : id))
}
