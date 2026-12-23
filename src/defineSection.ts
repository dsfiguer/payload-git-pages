import type { SectionDefinition } from './types.js'

/**
 * Returns the section as it is, with its slug kept in the type, so `createSite<typeof sections>`
 * can ask for one component per section.
 */
export const defineSection = <Slug extends string>(
  section: SectionDefinition & { slug: Slug },
): SectionDefinition & { slug: Slug } => section
