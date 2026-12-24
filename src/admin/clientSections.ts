'use client'

import { useConfig, useLocale } from '@payloadcms/ui'
import type { ClientField } from 'payload'
import { useMemo } from 'react'

import { FIELDS_COLLECTION_SLUG } from '../shared/constants.js'
import { flattenDocument } from '../shared/content.js'
import type { SectionShape } from '../shared/fields.js'
import { siteContent } from '../shared/siteValues.js'
import type { DocumentContent, Localization, SiteDocument, StoredContent, Theme } from '../types.js'
import type { SectionMeta } from './sectionMetas.js'

/** The fields inside the group named `name`; empty when there is none. */
export const groupFields = (
  fields: readonly ClientField[] | undefined,
  name: string,
): ClientField[] => {
  const group = fields?.find((field) => 'name' in field && field.name === name)
  return group && 'fields' in group ? group.fields : []
}

/** The page's client fields from the schema collection: the `sections` and `seo` groups (no `seo` on a global). */
export const usePageFields = (slug: string): { sections: ClientField[]; seo: ClientField[] } => {
  const { getEntityConfig } = useConfig()
  const collectionFields = getEntityConfig({ collectionSlug: FIELDS_COLLECTION_SLUG })?.fields
  return useMemo(() => {
    const page = groupFields(collectionFields, slug)
    return { sections: groupFields(page, 'sections'), seo: groupFields(page, 'seo') }
  }, [collectionFields, slug])
}

/** The section types `page` uses, with their client fields. */
export const useSectionShapes = (
  page: SiteDocument,
  metas: readonly SectionMeta[],
): SectionShape[] => {
  const { sections } = usePageFields(page.slug)
  return useMemo(
    () =>
      metas.flatMap((meta) => {
        const id = page.sections.find(({ type }) => type === meta.slug)?.id
        const fields = id ? groupFields(sections, id) : []
        return id ? [{ ...meta, fields }] : []
      }),
    [metas, page.sections, sections],
  )
}

/** Payload's localization from the client config (`false` without it). */
export const useLocalization = (): Localization => {
  const { config } = useConfig()
  return config.localization || false
}

/**
 * `stored` (all locales) as the site reads it in the admin's current locale, with fallback.
 * `themeDefault` is set on a page with a light/dark setting; the content then has its `theme`.
 */
export const usePageContent = (
  page: SiteDocument,
  metas: readonly SectionMeta[],
  stored: StoredContent,
  themeDefault: Theme | undefined,
): DocumentContent => {
  const shapes = useSectionShapes(page, metas)
  const localization = useLocalization()
  const locale = useLocale()?.code
  return useMemo(
    () =>
      siteContent(
        page,
        shapes,
        flattenDocument(
          page,
          shapes,
          stored,
          localization && locale ? { locale, localization } : undefined,
          themeDefault ? { defaultValue: themeDefault } : null,
        ),
        !localization,
      ),
    [page, shapes, stored, localization, locale, themeDefault],
  )
}
