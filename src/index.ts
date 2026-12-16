import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { createEndpoints } from './endpoints/index.js'
import { type GitPagesOptions, resolveOptions } from './options.js'
import { createSchemaCollection } from './payload/schemaCollection.js'
import { createRuntime } from './runtime.js'
import { componentPath } from './shared/componentPaths.js'
import { adminViewPaths } from './shared/routes.js'
import { gitPagesEn } from './translations.js'

export { imageField, linkField } from './fields/helpers.js'
export type {
  AccessAction,
  AccessArgs,
  AdminOptions,
  GitHubOptions,
  GitPagesOptions,
  LinksExtraFunction,
  LinksOptions,
  LinkTarget,
  MediaOptions,
  PageUrlFunction,
  PreviewOptions,
  ScheduleOptions,
  ThemeOption,
} from './options.js'
export type { GitPagesTranslations } from './translations.js'
export type {
  GlobalContent,
  GlobalDefinition,
  ImageValue,
  PageContent,
  PageDefinition,
  PreviewBreakpoint,
  SectionDefinition,
  Seo,
  Theme,
} from './types.js'

const clientPaths = {
  imageField: componentPath('client', 'ImageField'),
  linkUrlField: componentPath('client', 'LinkUrlField'),
  navLinks: componentPath('client', 'NavLinks'),
}
const viewPaths = {
  editor: componentPath('rsc', 'EditView'),
  list: componentPath('rsc', 'ListView'),
}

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

    const components = config.admin?.components

    return {
      ...config,
      admin: {
        ...config.admin,
        components: {
          ...components,
          afterNavLinks: [
            ...(components?.afterNavLinks ?? []),
            {
              clientProps: {
                disabled: options.disabled,
                label: options.admin.groupLabel,
              },
              path: clientPaths.navLinks,
            },
          ],
          views: {
            ...components?.views,
            // exact: older Payload matches a non-exact view on any route it starts with.
            gitPagesEdit: { Component: viewPaths.editor, exact: true, path: adminViewPaths.editor },
            gitPagesList: { Component: viewPaths.list, exact: true, path: adminViewPaths.list },
          },
        },
        // Kept when disabled too, so the import map stays the same.
        dependencies: {
          ...config.admin?.dependencies,
          ...Object.fromEntries(
            [...Object.values(clientPaths), ...Object.values(viewPaths)].map((path) => [
              path,
              { type: 'component', path },
            ]),
          ),
        },
      },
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
