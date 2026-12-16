import { SLUG_PATTERN } from './constants.js'

export const DRAFTS_FOLDER = '_drafts'

export type Layout = {
  contentDir: string
  /** `<contentDir>/_drafts/<slug>.json` */
  draftFile: (slug: string) => string
  draftsDir: string
  mediaDir: string
  mediaFile: (filename: string) => string
  /** `<contentDir>/<slug>.json` */
  pageFile: (slug: string) => string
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
  mediaDir,
}: {
  contentDir: string
  mediaDir: string
}): Layout => ({
  contentDir,
  draftFile: (slug) => `${contentDir}/${DRAFTS_FOLDER}/${assertSlug(slug)}.json`,
  draftsDir: `${contentDir}/${DRAFTS_FOLDER}`,
  mediaDir,
  mediaFile: (filename) => `${mediaDir}/${assertFilename(filename)}`,
  pageFile: (slug) => `${contentDir}/${assertSlug(slug)}.json`,
})
