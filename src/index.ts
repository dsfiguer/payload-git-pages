import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { createEndpoints } from './endpoints/index.js'
import { type GitPagesOptions, resolveOptions } from './options.js'
import { createSchemaCollection } from './payload/schemaCollection.js'
import { createRuntime } from './runtime.js'
import { gitPagesEn } from './translations.js'

export { imageField, linkField } from './fields/helpers.js'
export type {
  AccessAction,
  AccessArgs,
  AdminOptions,
  GitHubOptions,
  GitPagesOptions,
  MediaOptions,
  PreviewOptions,
  ScheduleOptions,
} from './options.js'
export type { GitPagesTranslations } from './translations.js'
export type {
  ImageValue,
  PageContent,
  PageDefinition,
  PreviewBreakpoint,
  SectionDefinition,
  Seo,
} from './types.js'

export const gitPages =
  (input: GitPagesOptions) =>
  (config: Config): Config => {
    const options = resolveOptions(input)
    const runtime = createRuntime(options)
    // English under every admin language (a language without our keys would show them raw);
    // the host's own translations win.
    const languages = Object.keys(config.i18n?.supportedLanguages ?? { en: true })
    const defaults = Object.fromEntries(
      languages.map((language) => [language, { 'git-pages': gitPagesEn }]),
    )

    return {
      ...config,
      collections: [...(config.collections ?? []), createSchemaCollection(options, config)],
      custom: { ...config.custom, gitPages: runtime },
      endpoints: [...(config.endpoints ?? []), ...createEndpoints()],
      i18n: {
        ...config.i18n,
        translations: deepMergeSimple(defaults, config.i18n?.translations ?? {}),
      },
      onInit: options.disabled
        ? config.onInit
        : async (payload) => {
            await config.onInit?.(payload)
            runtime.engineFor(payload)
          },
    }
  }
