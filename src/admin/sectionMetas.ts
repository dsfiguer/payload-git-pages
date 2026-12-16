import type { SectionDefinition } from '../types.js'

/**
 * A section type without its fields. Section fields hold functions (validators, editors), so the
 * server view passes these and the client reads the fields from Payload's client config.
 */
export type SectionMeta = Omit<SectionDefinition, 'fields'>

export const sectionMetas = (sections: readonly SectionDefinition[]): SectionMeta[] =>
  sections.map(({ interfaceName, label, slug, summaryField }) => ({
    interfaceName,
    label,
    slug,
    summaryField,
  }))
