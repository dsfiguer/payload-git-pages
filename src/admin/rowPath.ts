import type { FormState } from 'payload'

/** A form path with each row's index replaced by the row's id. */
export type RowAddress = ({ id: string } | { name: string })[]

const rowsAt = (fields: FormState, path: string) => fields[path]?.rows ?? []

/** Where `path` is, in a form that holds it, so it can be found again after rows moved. */
export const addressOf = (fields: FormState, path: string): RowAddress => {
  const segments = path.split('.')
  return segments.map((name, index) => {
    const row = rowsAt(fields, segments.slice(0, index).join('.'))[Number(name)]
    return row ? { id: row.id } : { name }
  })
}

/** The path `address` has in `fields` now; null when one of its rows is gone. */
export const pathOf = (fields: FormState, address: RowAddress): null | string => {
  let path = ''
  for (const part of address) {
    let name: string
    if ('id' in part) {
      const index = rowsAt(fields, path).findIndex(({ id }) => id === part.id)
      if (index === -1) {
        return null
      }
      name = String(index)
    } else {
      ;({ name } = part)
    }
    path = path ? `${path}.${name}` : name
  }
  return path
}
