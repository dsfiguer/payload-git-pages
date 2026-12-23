/**
 * Spread on a section's root element so clicking it in the preview opens its fields. For a
 * section of a global, pass the global's slug: `sectionAttrs(id, { global: 'header' })`.
 */
export const sectionAttrs = (
  id: string,
  options?: { global?: string },
): { 'data-global'?: string; 'data-section': string } => ({
  'data-section': id,
  ...(options?.global === undefined ? {} : { 'data-global': options.global }),
})
