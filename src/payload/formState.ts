import { buildFormState } from '@payloadcms/ui/utilities/buildFormState'
import type { FormState, PayloadRequest } from 'payload'

import { FIELDS_COLLECTION_SLUG } from '../shared/constants.js'
import { pageSchemaPath } from '../shared/schemaPath.js'
import type { DocumentContent } from '../types.js'

/**
 * The editor's first form state, built on the server. `buildFormState` is a deep import that is
 * not documented as public API; the arguments are the ones Payload's own edit view passes.
 * `docPermissions` of `{ fields: true }` makes every field readable and editable: access is the
 * plugin's own `access` option.
 */
export const buildPageFormState = async ({
  data,
  pageSlug,
  req,
}: {
  data: DocumentContent
  pageSlug: string
  req: PayloadRequest
}): Promise<FormState> => {
  const { state } = await buildFormState({
    collectionSlug: FIELDS_COLLECTION_SLUG,
    data,
    docPermissions: { fields: true },
    docPreferences: { fields: {} },
    operation: 'update',
    renderAllFields: true,
    req,
    schemaPath: pageSchemaPath(pageSlug),
    skipValidation: true,
  })
  return state
}
