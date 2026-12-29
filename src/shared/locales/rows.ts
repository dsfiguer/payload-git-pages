import { type DataField, type FieldShape, rowFields } from '../fields.js'
import { asObject, isObject, type JsonObject } from '../objects.js'

/** The keys of a row that are Payload's own, not fields. */
export const ROW_KEYS: readonly string[] = ['blockName', 'blockType', 'id']

export const isRowId = (id: unknown): boolean =>
  (typeof id === 'string' && id !== '') || (typeof id === 'number' && id !== 0)

/**
 * The id of each row. Payload merges rows by id, taking the first that has it, so a hand-written
 * row without a usable id, or with that of a row before it, gets its index, with a suffix when
 * another row has that id. The same rows always get the same ids.
 */
const rowIds = (rows: readonly JsonObject[]): unknown[] => {
  const ids = rows.map(({ id }) => id)
  const taken = new Set(ids.filter(isRowId).map(String))
  return ids.map((stored, index) => {
    if (isRowId(stored) && ids.findIndex((id) => String(id) === String(stored)) === index) {
      return stored
    }
    let id = String(index)
    while (taken.has(id)) {
      id = `${id}-${index}`
    }
    taken.add(id)
    return id
  })
}

type EachNested = (fields: readonly FieldShape[], data: JsonObject) => JsonObject

/**
 * Applies `each` to the nested data of a group, array or blocks value; other values unchanged.
 * An entry of a list that is no row, which only a hand edit makes, is left out.
 */
export const mapNested = (
  field: DataField,
  value: unknown,
  each: EachNested,
  giveRowIds = false,
): unknown => {
  if (field.type === 'group') {
    return each(field.fields ?? [], asObject(value))
  }
  if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
    const rows = value.filter(isObject)
    const ids = giveRowIds ? rowIds(rows) : null
    return rows.map((row, index) => {
      const fields = rowFields(field, row)
      return fields ? each(fields, ids ? { ...row, id: ids[index] } : row) : row
    })
  }
  return value
}
