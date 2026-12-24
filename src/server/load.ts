import { access, readFile } from 'node:fs/promises'
import path from 'node:path'

import type { Payload } from 'payload'

import type { ResolvedOptions } from '../options.js'
import { getRuntime } from '../runtime.js'
import { flattenGlobal, flattenPage, parseContentBytes } from '../shared/content.js'
import { parseJsonBytes } from '../shared/json.js'
import { createLayout } from '../shared/layout.js'
import { localeCodes, type LocaleOptions } from '../shared/locales.js'
import { asObject } from '../shared/objects.js'
import { siteContent } from '../shared/siteValues.js'
import { pageTheme } from '../shared/theme.js'
import type {
  DocumentKind,
  GlobalContent,
  GlobalDefinition,
  PageContent,
  PageDefinition,
} from '../types.js'
import { withDocuments } from './documents.js'
import { loadDraft } from './index.js'

type LoadArgs = {
  /**
   * The request's headers (`await headers()` in Next.js), to show the saved draft to whoever
   * `loadDraft` allows. Leave it out to show the live file to everyone.
   */
  draftHeaders?: Headers
  /** Defaults to the default locale; ignored without localization. */
  locale?: string
  payload: Payload
  slug: string
}

export type LoadPageArgs = LoadArgs

export type LoadGlobalArgs = LoadArgs

export type LoadedPage = {
  content: PageContent
  /** `content` is the saved draft, not the live file. */
  draftShown: boolean
  page: PageDefinition
}

export type LoadedGlobal = {
  content: GlobalContent
  /** `content` is the saved draft, not the live file. */
  draftShown: boolean
  global: GlobalDefinition
}

const warnedFolders = new Set<string>()

/**
 * Warns once when the folder of a missing file is missing too: normal before the first publish,
 * but on a serverless host it means the content was left out of the deployed function.
 */
const warnWithoutFolder = async (payload: Payload, folder: string): Promise<void> => {
  if (warnedFolders.has(folder)) {
    return
  }
  try {
    await access(folder)
  } catch {
    warnedFolders.add(folder)
    payload.logger.warn(
      `[@dsfiguer/payload-git-pages] ${folder} does not exist, so the site shows default content. If content was published, include the folder in the deploy (outputFileTracingIncludes in Next.js).`,
    )
  }
}

/**
 * Read from the disk of the running site, never through the plugin's storage, so a public request
 * never calls GitHub. `github.dir` is left out: it is where the root folder sits in the repo.
 */
const readLiveFile = async (
  payload: Payload,
  options: ResolvedOptions,
  kind: DocumentKind,
  slug: string,
): Promise<unknown> => {
  const layout = createLayout({
    contentDir: options.contentDir,
    globalsDir: options.globalsDir,
    mediaDir: options.media.dir,
  })
  const file = path.join(options.rootDir ?? process.cwd(), layout.liveFile({ kind, slug }))
  let bytes: Uint8Array
  try {
    bytes = await readFile(file)
  } catch (error) {
    if (asObject(error).code === 'ENOENT') {
      await warnWithoutFolder(payload, path.dirname(file))
      return undefined
    }
    throw error
  }
  const raw = parseContentBytes(bytes)
  if (raw === undefined) {
    const problem = parseJsonBytes(bytes) === undefined ? 'JSON' : 'a page or global file'
    throw new Error(
      `[@dsfiguer/payload-git-pages] ${file} is not ${problem}. Fix the file or restore it from git.`,
    )
  }
  return raw
}

type LoadedDocument<Definition> = {
  definition: Definition
  draftShown: boolean
  localeOptions: LocaleOptions | undefined
  raw: unknown
}

const loadDocument = async <Definition extends { slug: string }>(
  kind: DocumentKind,
  definitions: readonly Definition[],
  { draftHeaders, locale, payload, slug }: LoadArgs,
): Promise<LoadedDocument<Definition> | null> => {
  const definition = definitions.find((candidate) => candidate.slug === slug)
  if (!definition) {
    return null
  }
  const { localization } = payload.config
  let localeOptions: LocaleOptions | undefined
  if (localization) {
    const requested = locale ?? localization.defaultLocale
    const codes = localeCodes(localization)
    if (!codes.includes(requested)) {
      const loader = kind === 'page' ? 'loadPage' : 'loadGlobal'
      throw new Error(
        `[@dsfiguer/payload-git-pages] ${loader}: no locale "${requested}". Use one of: ${codes.join(', ')}.`,
      )
    }
    localeOptions = { locale: requested, localization }
  }
  const draft = draftHeaders
    ? await loadDraft({ headers: draftHeaders, kind, payload, slug })
    : null
  const draftShown = draft !== null
  return {
    definition,
    draftShown,
    localeOptions,
    raw: draftShown
      ? draft
      : await readLiveFile(payload, getRuntime(payload.config).options, kind, slug),
  }
}

/**
 * One locale of a page, ready to render; null for an unknown slug. Reads the live file under
 * `rootDir`, else `process.cwd()`; without one, every field has its default. `relationship` and
 * `upload` values are the documents the visitor may read, read from the database. For dynamic
 * rendering only when `draftHeaders` is passed.
 */
export const loadPage = async (args: LoadPageArgs): Promise<LoadedPage | null> => {
  const { options } = getRuntime(args.payload.config)
  const loaded = await loadDocument('page', options.pages, args)
  if (!loaded) {
    return null
  }
  const { definition, draftShown, localeOptions, raw } = loaded
  return {
    content: await withDocuments({
      content: siteContent(
        definition,
        options.sections,
        flattenPage(
          definition,
          options.sections,
          raw,
          localeOptions,
          pageTheme(definition, options.theme),
        ),
        localeOptions === undefined,
      ),
      headers: args.draftHeaders,
      locale: localeOptions?.locale ?? null,
      page: definition,
      payload: args.payload,
      sections: options.sections,
    }),
    draftShown,
    page: definition,
  }
}

/** One locale of a global, loaded as `loadPage` loads a page. */
export const loadGlobal = async (args: LoadGlobalArgs): Promise<LoadedGlobal | null> => {
  const { options } = getRuntime(args.payload.config)
  const loaded = await loadDocument('global', options.globals, args)
  if (!loaded) {
    return null
  }
  const { definition, draftShown, localeOptions, raw } = loaded
  return {
    content: await withDocuments({
      content: siteContent(
        definition,
        options.sections,
        flattenGlobal(definition, options.sections, raw, localeOptions),
        localeOptions === undefined,
      ),
      headers: args.draftHeaders,
      locale: localeOptions?.locale ?? null,
      page: definition,
      payload: args.payload,
      sections: options.sections,
    }),
    draftShown,
    global: definition,
  }
}
