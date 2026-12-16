'use client'

import { useAllFormFields } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { useMemo } from 'react'

import type { SectionShape } from '../shared/fields.js'
import { setLocaleData } from '../shared/locales.js'
import { asObject } from '../shared/objects.js'
import { seoFields } from '../shared/seo.js'
import type { PageContent, PageDefinition, StoredContent } from '../types.js'
import { useLocalization, usePageContent, useSectionShapes } from './clientSections.js'
import { formValues } from './formValues.js'
import { useMediaUrl, withMediaUrls } from './media.js'
import type { SectionMeta } from './sectionMetas.js'

/**
 * This locale's form values (`values`, for summaries), and the stored page with them merged in
 * as the site reads it, images through the admin (`previewContent`, for the preview).
 */
export const useEditorContent = ({
  locale,
  mediaPublicPath,
  metas,
  page,
  stored,
}: {
  locale: null | string
  mediaPublicPath: string
  metas: SectionMeta[]
  page: PageDefinition
  /** The page as saved, every locale. */
  stored: StoredContent
}): { previewContent: PageContent; sectionShapes: SectionShape[]; values: StoredContent } => {
  const sectionShapes = useSectionShapes(page, metas)
  const localization = useLocalization()
  const [formFields] = useAllFormFields()
  const values = useMemo((): StoredContent => {
    const data = asObject(reduceFieldsToValues(formFields, true))
    const sections: StoredContent['sections'] = {}
    for (const { id, type } of page.sections) {
      const shape = sectionShapes.find(({ slug }) => slug === type)
      sections[id] = shape ? formValues(shape.fields, asObject(asObject(data.sections)[id])) : {}
    }
    return { sections, seo: formValues(seoFields, asObject(data.seo)) }
  }, [formFields, page.sections, sectionShapes])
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
    return {
      sections,
      seo: setLocaleData(seoFields, asObject(stored.seo), values.seo, locale ?? '', localization),
    }
  }, [localization, locale, page.sections, sectionShapes, stored, values])
  // The preview gets content by message, never rendered on the server; images load through the
  // admin, which has them before the site.
  const mediaUrl = useMediaUrl(mediaPublicPath, { absolute: true })
  const content = usePageContent(page, metas, merged)
  const previewContent = useMemo(() => withMediaUrls(content, mediaUrl), [content, mediaUrl])
  return { previewContent, sectionShapes, values }
}
