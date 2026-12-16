import { FIELDS_COLLECTION_SLUG } from './constants.js'

/** A page's group in the schema collection: the schema path of the editor's form. */
export const pageSchemaPath = (pageSlug: string): string => `${FIELDS_COLLECTION_SLUG}.${pageSlug}`
