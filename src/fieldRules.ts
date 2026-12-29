import type { FieldShape } from './shared/fields.js'
import { isObject, kindOf } from './shared/objects.js'

export type FieldRuleViolation = { fix: string; path: string; problem: string }

const NOT_A_FIELD_FIX = 'Pass Payload fields: objects with a `type`.'

const notAnArray = (path: string, what: string, value: unknown): FieldRuleViolation => ({
  fix: NOT_A_FIELD_FIX,
  path,
  problem: `${what} must be an array, received ${kindOf(value)}`,
})

/**
 * The first field a section cannot use, or the first entry that is not a field (an object with
 * a string `type`; nested `fields`, `blocks` and `tabs` arrays of such objects): `join` lists
 * documents that point back at a saved one, which a section is not; a field's `access` is not
 * applied by the plugin, so it would look like a guard and be none; and `blocks` with `blockReferences` point at blocks defined elsewhere in the config. `path`
 * is the field names from the section's top, joined with `.` (blocks add the block slug).
 */
export const findFieldRuleViolation = (
  fields: readonly FieldShape[],
  parentPath = '',
): FieldRuleViolation | null => {
  for (const [index, field] of fields.entries()) {
    // The config is user input: the type says object, the value may be anything.
    const entry: unknown = field
    if (!isObject(entry) || typeof entry.type !== 'string') {
      return {
        fix: NOT_A_FIELD_FIX,
        path: [parentPath, String(index)].filter(Boolean).join('.'),
        problem: `expected a field object with a string type, received ${kindOf(entry)}`,
      }
    }
    const path =
      typeof field.name === 'string' && field.name
        ? [parentPath, field.name].filter(Boolean).join('.')
        : parentPath
    for (const key of ['fields', 'blocks', 'tabs'] as const) {
      if (field[key] !== undefined && !Array.isArray(field[key])) {
        return notAnArray(path, key, field[key])
      }
    }
    const malformedBlock = (field.blocks ?? []).findIndex(
      (block) => !isObject(block) || !Array.isArray(block.fields),
    )
    const malformedTab = (field.tabs ?? []).findIndex(
      (tab) => !isObject(tab) || !Array.isArray(tab.fields),
    )
    if (malformedBlock !== -1 || malformedTab !== -1) {
      return {
        fix: NOT_A_FIELD_FIX,
        path,
        problem: `${malformedBlock === -1 ? 'tabs' : 'blocks'} entries must be objects with a fields array`,
      }
    }
    if (isObject(entry.access) && Object.keys(entry.access).length > 0) {
      return {
        fix: 'Remove access, and limit who edits or publishes with the access option of the plugin.',
        path,
        problem: 'field access is not applied to section content',
      }
    }
    if (field.type === 'join') {
      return {
        fix: 'Use a relationship field.',
        path,
        problem: 'join fields need a saved document',
      }
    }
    if (field.type === 'blocks' && field.blockReferences?.length) {
      return {
        fix: 'Define the blocks inline.',
        path,
        problem: 'blockReferences are not supported',
      }
    }
    const nested: { fields: readonly FieldShape[]; path: string }[] = [
      ...(field.fields ? [{ fields: field.fields, path }] : []),
      ...(field.blocks ?? []).map((block) => ({
        fields: block.fields,
        path: [path, block.slug].filter(Boolean).join('.'),
      })),
      ...(field.tabs ?? []).map((tab) => ({
        fields: tab.fields,
        path: tab.name ? [path, tab.name].filter(Boolean).join('.') : path,
      })),
    ]
    for (const child of nested) {
      const violation = findFieldRuleViolation(child.fields, child.path)
      if (violation) {
        return violation
      }
    }
  }
  return null
}
