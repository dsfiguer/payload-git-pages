import path from 'node:path'

import {
  contentFolder,
  describe,
  optionError,
  rejectUnknownKeys,
  validKeys,
} from './options/checks.js'
import { defaults } from './options/defaults.js'
import { resolveGlobals, resolvePages, resolveSections } from './options/documents.js'
import { resolveGitHub } from './options/github.js'
import {
  resolveAdmin,
  resolveHooks,
  resolveLinks,
  resolveMedia,
  resolvePreview,
  resolveSchedule,
} from './options/settings.js'
import type { GitPagesOptions, ResolvedOptions } from './options/types.js'
import { isObject, kindOf } from './shared/objects.js'

export { optionError } from './options/checks.js'
export type * from './options/types.js'

/**
 * Validates every option when the config is built and fills in the defaults. Throws
 * `optionError`s: unknown keys at any level, wrong types, and values that cannot work.
 */
export const resolveOptions = (input: GitPagesOptions | undefined): ResolvedOptions => {
  if (!isObject(input)) {
    throw optionError(
      'options',
      `expected an object, received ${kindOf(input)}`,
      'Pass { sections, pages }.',
    )
  }
  rejectUnknownKeys('', input, validKeys.options)
  const {
    access,
    contentDir = defaults.contentDir,
    disabled = false,
    globalsDir = defaults.globalsDir,
    rootDir,
  } = input

  if (typeof disabled !== 'boolean') {
    throw optionError(
      'disabled',
      `expected a boolean, received ${kindOf(disabled)}`,
      'Pass true or false.',
    )
  }
  if (access !== undefined && typeof access !== 'function') {
    throw optionError(
      'access',
      `expected a function, received ${kindOf(access)}`,
      'Pass ({ action, kind, page, req }) => boolean.',
    )
  }
  if (rootDir !== undefined && (typeof rootDir !== 'string' || !path.isAbsolute(rootDir))) {
    throw optionError(
      'rootDir',
      `${describe(rootDir)} is not absolute`,
      'Resolve it with path.resolve(…).',
    )
  }

  const sections = resolveSections(input.sections)
  const sectionSlugs = sections.map(({ slug }) => slug)
  const pages = resolvePages(input.pages, sectionSlugs)
  const resolvedContentDir = contentFolder('contentDir', contentDir)
  const resolvedGlobalsDir = contentFolder('globalsDir', globalsDir)
  if (resolvedGlobalsDir === resolvedContentDir) {
    throw optionError(
      'globalsDir',
      `"${resolvedGlobalsDir}" is also contentDir`,
      "Use separate folders, such as 'content/globals'.",
    )
  }
  return {
    access: access ?? null,
    admin: resolveAdmin(input.admin),
    contentDir: resolvedContentDir,
    disabled,
    github: resolveGitHub(input.github),
    globals: resolveGlobals(input.globals, sectionSlugs, pages),
    globalsDir: resolvedGlobalsDir,
    hooks: resolveHooks(input.hooks),
    links: resolveLinks(input.links),
    media: resolveMedia(input.media),
    pages,
    preview: resolvePreview(input.preview),
    rootDir: rootDir ?? null,
    schedule: resolveSchedule(input.schedule),
    sections,
  }
}
