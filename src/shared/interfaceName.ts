import type { SectionDefinition } from '../types.js'

const pascalCase = (slug: string): string =>
  slug
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')

/** The name of the TypeScript interface generated for a section type. */
export const interfaceNameOf = ({
  interfaceName,
  slug,
}: Pick<SectionDefinition, 'interfaceName' | 'slug'>): string =>
  interfaceName ?? `${pascalCase(slug)}Section`
