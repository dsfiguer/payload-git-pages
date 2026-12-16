'use client'

/**
 * Every use of Payload admin internals by the editor's client side; src/payload/formState.ts
 * holds the server side. A Payload upgrade that breaks the editor should only need fixes here.
 * Depends on, none of it documented as public API:
 * - DocumentInfoProvider's props, filled in for a document that isn't one (the schema collection
 *   has no documents): `currentEditor`, `docPermissions`, `initialData` and the version counts.
 * - `getFormState`'s arguments (as Payload's own edit view sends them), with `docPermissions`
 *   `{ fields: true }` meaning every field is readable and editable.
 * - The form reducer's `REPLACE_STATE` and `ADD_SERVER_ERRORS` actions and their fields.
 * - RenderFields' `permissions={true}` (all fields allowed) and its schema path convention.
 * - The locale switcher's markup: `.popup-button-list__button` holding a `[data-locale]`.
 */

import {
  DocumentInfoProvider,
  RenderFields,
  useAuth,
  type useForm,
  useServerFunctions,
} from '@payloadcms/ui'
import type { ClientField, FormState } from 'payload'
import React, { useCallback } from 'react'

import { FIELDS_COLLECTION_SLUG } from '../shared/constants.js'
import { pageSchemaPath } from '../shared/schemaPath.js'
import type { PageContent } from '../types.js'

/** Every field readable and editable; access is the plugin's own `access` option. */
const ALL_FIELDS = { fields: true } as const

/** The document context Payload's fields expect, for a page that isn't a Payload document. */
export function PageDocument({
  children,
  initialData,
  initialState,
}: {
  children: React.ReactNode
  initialData: PageContent
  initialState: FormState
}): React.JSX.Element {
  const { user } = useAuth()
  return (
    <DocumentInfoProvider
      collectionSlug={FIELDS_COLLECTION_SLUG}
      // Typed to the host's user type, which the plugin cannot name.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion
      currentEditor={user as never}
      docPermissions={ALL_FIELDS}
      hasPublishedDoc={false}
      initialData={initialData}
      initialState={initialState}
      isLocked={false}
      lastUpdateTime={0}
      mostRecentVersionIsAutosaved={false}
      unpublishedVersionCount={0}
      versionCount={0}
    >
      {children}
    </DocumentInfoProvider>
  )
}

/**
 * Asks the server for `formState` re-built and validated, as Payload's form does. Always
 * validated: a reply only marks a field invalid, and a field shows its error only once the form
 * is submitted, so a reply that is late for a save's field errors cannot hide them.
 */
export const useFormStateRequest = (
  pageSlug: string,
): ((formState: FormState) => Promise<FormState>) => {
  const { getFormState } = useServerFunctions()
  return useCallback(
    async (formState: FormState): Promise<FormState> => {
      const { state } = await getFormState({
        collectionSlug: FIELDS_COLLECTION_SLUG,
        docPermissions: ALL_FIELDS,
        docPreferences: { fields: {} },
        formState,
        operation: 'update',
        schemaPath: pageSchemaPath(pageSlug),
        skipValidation: false,
      })
      return state ?? formState
    },
    [getFormState, pageSlug],
  )
}

type DispatchFields = ReturnType<typeof useForm>['dispatchFields']

/** Loads `state` into the form, replacing every field. */
export const replaceFormState = (dispatchFields: DispatchFields, state: FormState): void =>
  dispatchFields({ type: 'REPLACE_STATE', optimize: false, sanitize: true, state })

/** Shows server errors on their fields (form paths). */
export const addFieldErrors = (
  dispatchFields: DispatchFields,
  errors: { message: string; path: string }[],
): void => dispatchFields({ type: 'ADD_SERVER_ERRORS', errors })

/** Payload's fields for `fields` at form path `path` of the page's group. */
export function PageFields({
  fields,
  pageSlug,
  path,
}: {
  fields: ClientField[]
  pageSlug: string
  path: string
}): React.JSX.Element {
  return (
    <RenderFields
      fields={fields}
      forceRender
      parentIndexPath=""
      parentPath={path}
      parentSchemaPath={`${pageSchemaPath(pageSlug)}.${path}`}
      permissions={true}
    />
  )
}

/** The locale code of a click in Payload's locale selector (buttons in a portal); else null. */
export const localeOfClick = (target: Element | null): null | string =>
  target
    ?.closest('.popup-button-list__button')
    ?.querySelector('[data-locale]')
    ?.getAttribute('data-locale') ?? null
