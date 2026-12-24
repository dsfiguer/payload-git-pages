import { createHash } from 'node:crypto'

import { GitPagesError } from '../errors.js'
import { isPlainFilename } from '../shared/layout.js'
import type { Actor, PageDeps } from './deps.js'

type OutputFormat = 'avif' | 'gif' | 'jpeg' | 'png' | 'webp'

const formats: Record<string, { extension: string; format: OutputFormat }> = {
  avif: { extension: 'avif', format: 'avif' },
  gif: { extension: 'gif', format: 'gif' },
  jpeg: { extension: 'jpg', format: 'jpeg' },
  png: { extension: 'png', format: 'png' },
  webp: { extension: 'webp', format: 'webp' },
}

/** The file extensions the admin lists and serves, in lower case, with their content types. */
export const mediaContentTypes: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

const contentTypeOf = (filename: string): string | undefined => {
  const extension = filename.split('.').pop()?.toLowerCase() ?? ''
  return Object.hasOwn(mediaContentTypes, extension) ? mediaContentTypes[extension] : undefined
}

/** Whether `uploadImage` named the file by its content, so the name always means the same bytes. */
export const isContentHashName = (filename: string): boolean => /^[0-9a-f]{16}\./.test(filename)

/** A byte count for messages: `512 KB`, `2.5 MB`. */
export const formatSize = (bytes: number): string =>
  bytes >= 1024 * 1024
    ? `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`
    : `${Math.round(bytes / 1024)} KB`

/** The largest image decoded; a small file can claim far more pixels than memory holds. */
const MAX_MEGAPIXELS = 64

export type UploadedImage = { height: number; src: string; width: number }

/**
 * Stores an uploaded image in the media folder as `<sha256 prefix>.<ext>`, so the same image is
 * stored once. Still images are turned upright, scaled down to `media.maxWidth` and stripped of
 * metadata (camera, location); animated ones are stored as uploaded.
 */
export const uploadImage = async (
  deps: Pick<PageDeps, 'layout' | 'options' | 'sharp' | 'storage'>,
  actor: Actor,
  bytes: Uint8Array,
): Promise<UploadedImage> => {
  const { maxBytes, maxWidth, publicPath } = deps.options.media
  if (bytes.length > maxBytes) {
    throw new GitPagesError('too-large', { size: formatSize(maxBytes) })
  }
  const { sharp } = deps
  if (!sharp) {
    throw new Error(
      '[@dsfiguer/payload-git-pages] Image uploads need `sharp` in your Payload config. Pass sharp to buildConfig.',
    )
  }
  // Reads the header only, so any size is safe; the limit is checked below, with its own error.
  // sharp throws, rather than rejects, on some input (an empty body).
  const metadata = await Promise.resolve()
    .then(() => sharp(bytes, { limitInputPixels: false }).metadata())
    .catch(() => null)
  const detected =
    metadata?.format === 'heif' && metadata.compression === 'av1' ? 'avif' : metadata?.format
  const target = detected ? formats[detected] : undefined
  if (!metadata || !target || !metadata.width || !metadata.height) {
    throw new GitPagesError('bad-image')
  }
  const limitInputPixels = MAX_MEGAPIXELS * 1_000_000
  if (metadata.width * metadata.height > limitInputPixels) {
    throw new GitPagesError('too-many-pixels', { megapixels: MAX_MEGAPIXELS })
  }
  let output = bytes
  let { height, width } = metadata
  if ((metadata.pages ?? 1) === 1) {
    const processed = await sharp(bytes, { limitInputPixels })
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .toFormat(target.format)
      .toBuffer({ resolveWithObject: true })
      // The header was readable and the rest is not: an upload cut off, or a damaged file.
      .catch((error: unknown) => {
        throw new GitPagesError('bad-image', {}, { cause: error })
      })
    output = new Uint8Array(processed.data)
    ;({ height, width } = processed.info)
  }
  const filename = `${createHash('sha256').update(output).digest('hex').slice(0, 16)}.${target.extension}`
  const path = deps.layout.mediaFile(filename)
  // The folder's listing, not a read: that would download the whole image from GitHub.
  if (!(await deps.storage.list(deps.layout.mediaDir)).includes(filename)) {
    try {
      await deps.storage.commit({
        author: actor.author,
        checkLfs: true,
        expect: { [path]: null },
        files: [{ bytes: output, path }],
        message: `Add image ${filename}`,
        quiet: true,
      })
    } catch (error) {
      // A concurrent upload of the same image wrote the same bytes.
      if (!(error instanceof GitPagesError && error.code === 'stale')) {
        throw error
      }
    }
  }
  return { height, src: `${publicPath}/${filename}`, width }
}

/** The names of the stored images the admin can show, sorted. */
export const listMedia = async (deps: PageDeps): Promise<string[]> =>
  (await deps.storage.list(deps.layout.mediaDir))
    .filter((filename) => contentTypeOf(filename) !== undefined)
    // A copy made by `filter`, so sorting changes nothing shared.
    // oxlint-disable-next-line unicorn/no-array-sort
    .sort()

/** An image's bytes and content type; null for a name that is not a plain image file name or is missing. */
export const readMedia = async (
  deps: PageDeps,
  filename: string,
): Promise<{ bytes: Uint8Array; contentType: string; filename: string } | null> => {
  const contentType = contentTypeOf(filename)
  if (!contentType || !isPlainFilename(filename)) {
    return null
  }
  const stored = await deps.storage.read(deps.layout.mediaFile(filename))
  return stored ? { bytes: stored.bytes, contentType, filename } : null
}
