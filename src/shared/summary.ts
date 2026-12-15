import { dataFields, type FieldShape } from './fields.js'
import { richTextPlain } from './richText.js'

const MAX_LENGTH = 60

const quote = (text: string): string =>
  `"${text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH)}…` : text}"`

const textOf = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : richTextPlain(value)

/** A collapsed section's summary from one locale's data. */
export const sectionSummary = (
  section: { fields: readonly FieldShape[]; summaryField?: string },
  data: Record<string, unknown>,
): string => {
  if (section.summaryField) {
    const text = textOf(data[section.summaryField])
    if (text) {
      return quote(text)
    }
  }
  const fields = dataFields(section.fields)
  for (const field of fields) {
    if (field.type === 'text' || field.type === 'textarea' || field.type === 'richText') {
      const text = textOf(data[field.name])
      if (text) {
        return quote(text)
      }
    }
  }
  const arrayField = fields.find((field) => field.type === 'array')
  const rows = arrayField && data[arrayField.name]
  return Array.isArray(rows) && rows.length
    ? `${rows.length} item${rows.length === 1 ? '' : 's'}`
    : ''
}
