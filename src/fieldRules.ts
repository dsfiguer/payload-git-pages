import type { FieldShape } from './shared/fields.js'

export type FieldRuleViolation = { fix: string; path: string; problem: string }

const DATABASE_ID_TYPES = new Set(['join', 'relationship', 'upload'])

/**
 * The first field a section cannot use: `upload`, `relationship` and `join` store database ids,
 * and `blocks` with `blockReferences` point at blocks defined elsewhere in the config. `path`
 * is the field names from the section's top, joined with `.` (blocks add the block slug).
 */
export const findFieldRuleViolation = (
  fields: readonly FieldShape[],
  parentPath = '',
): FieldRuleViolation | null => {
  for (const field of fields) {
    const path = field.name ? [parentPath, field.name].filter(Boolean).join('.') : parentPath
    if (DATABASE_ID_TYPES.has(field.type)) {
      return {
        fix: 'Use imageField() for images, or a text field.',
        path,
        problem: `${field.type} fields store database ids`,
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
