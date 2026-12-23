'use client'

import { useAllFormFields } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { useMemo } from 'react'

import type { SectionShape } from '../shared/fields.js'
import { setLocaleData } from '../shared/locales.js'
import { asObject } from '../shared/objects.js'
import { seoFields } from '../shared/seo.js'
import type { DocumentContent, SiteDocument, StoredContent, Theme } from '../types.js'
import { useLocalization, usePageContent, useSectionShapes } from './clientSections.js'
import { pageFormValues } from './formValues.js'
import { useMediaUrl, withMediaUrls } from './media.js'
import type { SectionMeta } from './sectionMetas.js'
import { type LoadedDocuments, useContentWithDocuments } from './useDocuments.js'

/**
 * This locale's form values (`values`, for summaries), and the stored page with them merged in
 * as the site reads it, with its documents and images through the admin (`previewContent`, for the
 * preview; null while the first documents load). `documents` are the ones it points at.
 */
export const useEditorContent = ({
  locale,
  mediaPublicPath,
  metas,
  order,
  page,
  stored,
  theme,
}: {
  locale: null | string
  mediaPublicPath: string
  metas: SectionMeta[]
  /** The section ids as the editor shows them. */
  order: string[]
  page: SiteDocument
  /** The page as saved, every locale. */
  stored: StoredContent
  /** A page with a light/dark setting: its default and the value the editor shows. */
  theme: { defaultValue: Theme; value: Theme } | undefined
}): {
  documents: LoadedDocuments
  previewContent: DocumentContent | null
  sectionShapes: SectionShape[]
  values: StoredContent
} => {
  const sectionShapes = useSectionShapes(page, metas)
  const localization = useLocalization()
  const [formFields] = useAllFormFields()
  const values = useMemo(
    (): StoredContent =>
      pageFormValues(asObject(reduceFieldsToValues(formFields, true)), page, sectionShapes),
    [formFields, page, sectionShapes],
  )
  const merged = useMemo((): StoredContent => {
    const sections = { ...stored.sections }
    for (const { id, type } of page.sections) {
      const shape = sectionShapes.find(({ slug }) => slug === type)
      if (shape) {
        sections[id] = setLocaleData(
          shape.fields,
          asObject(stored.sections[id]),
          values.sections[id] ?? {},
          locale ?? '',
          localization,
        )
      }
    }
    if (page.kind === 'global') {
      return { order, sections }
    }
    return {
      order,
      sections,
      seo: setLocaleData(
        seoFields,
        asObject(stored.seo),
        asObject(values.seo),
        locale ?? '',
        localization,
      ),
      ...(theme ? { theme: theme.value } : {}),
    }
  }, [localization, locale, order, page.kind, page.sections, sectionShapes, stored, theme, values])
  // The preview gets content by message, never rendered on the server; images load through the
  // admin, which has them before the site.
  const mediaUrl = useMediaUrl(mediaPublicPath, { absolute: true })
  const content = usePageContent(page, metas, merged, theme?.defaultValue)
  const withImages = useMemo(() => withMediaUrls(content, mediaUrl), [content, mediaUrl])
  const { content: previewContent, documents } = useContentWithDocuments(
    page,
    sectionShapes,
    withImages,
  )
  return { documents, previewContent, sectionShapes, values }
}
