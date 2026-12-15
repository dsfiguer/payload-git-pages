import type { FeatureProviderServer } from '@payloadcms/richtext-lexical'
import { lexicalEditor, LinkFeature } from '@payloadcms/richtext-lexical'
import type { RichTextAdapter, RichTextAdapterProvider } from 'payload'

import { asObject, isObject } from '../shared/objects.js'

// The feature types carry three generics that differ per feature; the list holds them all.
// oxlint-disable-next-line typescript/no-explicit-any
type AnyFeature = FeatureProviderServer<any, any, any>

const isFeatureList = (value: unknown): value is AnyFeature[] =>
  Array.isArray(value) && value.every((feature) => isObject(feature) && 'key' in feature)

/**
 * `features` minus those that store database ids: upload and relationship nodes, and internal
 * links (the link feature again, with no collections to link to).
 */
export const featuresWithoutIds = (features: AnyFeature[]): AnyFeature[] =>
  features
    .filter(({ key }) => key !== 'upload' && key !== 'relationship')
    .map((feature) => {
      if (feature.key !== 'link') {
        return feature
      }
      const { disabledCollections: _ignored, ...props } = asObject(feature.serverFeatureProps)
      return LinkFeature({ ...props, enabledCollections: [] })
    })

/**
 * The editor for rich text fields without their own: the config's Lexical editor with the
 * id-storing features removed. When the config's editor is not Lexical it is used as it is.
 * Payload calls this while sanitizing the config, with the config's editor already resolved.
 */
export const sectionEditor: RichTextAdapterProvider = async (args) => {
  const hostEditor = args.config.editor
  if (!hostEditor) {
    throw new Error(
      '[@dsfiguer/payload-git-pages] A rich text field needs an `editor` in the Payload config.',
    )
  }
  const hostFeatures: unknown = 'features' in hostEditor ? hostEditor.features : undefined
  if (!isFeatureList(hostFeatures)) {
    return hostEditor
  }
  const editor = await lexicalEditor({ features: () => featuresWithoutIds(hostFeatures) })(args)
  // Lexical's adapter types its value as a Lexical state, narrower than the provider's `object`.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return editor as unknown as RichTextAdapter
}
