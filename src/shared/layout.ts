import type { DocumentKind, SiteDocument } from '../types.js'
import { SLUG_PATTERN } from './constants.js'

export const DRAFTS_FOLDER = '_drafts'

type DocumentRef = Pick<SiteDocument, 'kind' | 'slug'>

export type Layout = {
  /** `<contentDir or globalsDir>/_drafts/<slug>.json` */
  draftFile: (page: DocumentRef) => string
  /** The folder of the drafts of pages or of globals. */
  draftsDir: (kind: DocumentKind) => string
  /** `<contentDir or globalsDir>/<slug>.json` */
  liveFile: (page: DocumentRef) => string
  /** The folder of the live files of pages or of globals. */
  liveDir: (kind: DocumentKind) => string
  mediaDir: string
  mediaFile: (filename: string) => string
}

export const isValidSlug = (slug: string): boolean => SLUG_PATTERN.test(slug)

/** A file name of letters, digits, `_`, `-` and `.` only, so it cannot point outside the media folder. */
export const isPlainFilename = (filename: string): boolean =>
  /^[\w.-]+$/.test(filename) && !filename.includes('..')

/** The page slug of a file name in the content or drafts folder; null for other files. */
export const slugOfFile = (filename: string): null | string =>
  /^[a-z0-9-]+\.json$/.test(filename) ? filename.slice(0, -'.json'.length) : null

const assertSlug = (slug: string): string => {
  if (!isValidSlug(slug)) {
    throw new Error(`Invalid page slug: ${slug}`)
  }
  return slug
}

const assertFilename = (filename: string): string => {
  if (!isPlainFilename(filename)) {
    throw new Error(`Invalid media filename: ${filename}`)
  }
  return filename
}

/**
 * Every path the plugin reads or writes, relative to the site root (the repo root, or the
 * `github.dir` folder inside it). The one place paths are built.
 */
export const createLayout = ({
  contentDir,
  globalsDir,
  mediaDir,
}: {
  contentDir: string
  globalsDir: string
  mediaDir: string
}): Layout => {
  const liveDir = (kind: DocumentKind): string => (kind === 'global' ? globalsDir : contentDir)
  return {
    draftFile: ({ kind, slug }) => `${liveDir(kind)}/${DRAFTS_FOLDER}/${assertSlug(slug)}.json`,
    draftsDir: (kind) => `${liveDir(kind)}/${DRAFTS_FOLDER}`,
    liveDir,
    liveFile: ({ kind, slug }) => `${liveDir(kind)}/${assertSlug(slug)}.json`,
    mediaDir,
    mediaFile: (filename) => `${mediaDir}/${assertFilename(filename)}`,
  }
}
