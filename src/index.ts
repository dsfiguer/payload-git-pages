import type { Config } from 'payload'
import { deepMergeSimple } from 'payload/shared'

import { navTextFor } from './admin/navText.js'
import { createEndpoints } from './endpoints/index.js'
import { type GitPagesOptions, resolveOptions } from './options.js'
import { createSchemaCollection } from './payload/schemaCollection.js'
import { createRuntime } from './runtime.js'
import { componentPath } from './shared/componentPaths.js'
import { adminViewPaths } from './shared/routes.js'
import { gitPagesEn } from './translations.js'

export { defineSection } from './defineSection.js'
export { imageField, linkField } from './fields/helpers.js'
export type {
  AccessAction,
  AccessArgs,
  AdminOptions,
  AfterPublishArgs,
  AfterPublishFunction,
  CommitAuthorFunction,
  GitHubOptions,
  GitHubTokenOption,
  GitPagesOptions,
  HooksOptions,
  LinksExtraFunction,
  LinksOptions,
  LinkTarget,
  MediaOptions,
  PageUrlFunction,
  PreviewOptions,
  ScheduleOptions,
} from './options.js'
export type { GitPagesTranslations } from './translations.js'
export type {
  Author,
  GlobalContent,
  GlobalDefinition,
  ImageValue,
  PageContent,
  PageDefinition,
  PreviewBreakpoint,
  SectionDefinition,
  Seo,
} from './types.js'

const clientPaths = {
  imageField: componentPath('client', 'ImageField'),
  linkUrlField: componentPath('client', 'LinkUrlField'),
  navGroup: componentPath('rsc', 'NavigationGroup'),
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
          beforeNavLinks: [
            ...(components?.beforeNavLinks ?? []),
            {
              clientProps: {
                disabled: options.disabled,
                group: options.admin.group,
                label: options.admin.label,
              },
              path: clientPaths.navGroup,
            },
          ],
          views: {
            ...components?.views,
            // Payload sets a custom view's tab title from its static `meta`, so each page and
            // global has a view of its own (listed before the generic editor view, which wins
            // only for unknown slugs) to carry its label.
            ...Object.fromEntries(
              [...options.pages, ...options.globals].map(({ label, slug }) => [
                `gitPagesEdit-${slug}`,
                {
                  Component: viewPaths.editor,
                  exact: true,
                  meta: { title: label },
                  path: adminViewPaths.editor.replace(':slug', slug),
                },
              ]),
            ),
            // exact: older Payload matches a non-exact view on any route it starts with.
            gitPagesEdit: { Component: viewPaths.editor, exact: true, path: adminViewPaths.editor },
            gitPagesList: {
              Component: viewPaths.list,
              exact: true,
              meta: { title: navTextFor(options.admin.label, 'en') },
              path: adminViewPaths.list,
            },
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
            if (options.github?.token === '' && process.env.NODE_ENV === 'production') {
              payload.logger.warn(
                '[@dsfiguer/payload-git-pages] github.token is not set. The admin is view-only and shows the content files on this server. Set a token with Contents read and write on the repo to save and publish.',
              )
            }
            runtime.engineFor(payload)
          },
    }
  }
