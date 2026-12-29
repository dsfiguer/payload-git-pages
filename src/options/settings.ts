import { isObject, kindOf } from '../shared/objects.js'
import type { PreviewBreakpoint } from '../types.js'
import {
  contentFolder,
  describe,
  expectArray,
  expectNonEmptyString,
  expectObject,
  expectPositiveInteger,
  isPositiveInteger,
  optionError,
  rejectUnknownKeys,
  validKeys,
} from './checks.js'
import { defaults } from './defaults.js'
import type {
  AdminOptions,
  HooksOptions,
  LinksOptions,
  MediaOptions,
  PageUrlFunction,
  PreviewOptions,
  ResolvedHooks,
  ResolvedOptions,
  ScheduleOptions,
} from './types.js'

const defaultBreakpoints: PreviewBreakpoint[] = [
  { height: 900, label: 'Desktop', width: 1440 },
  { height: 1024, label: 'Tablet', width: 768 },
  { height: 667, label: 'Mobile', width: 375 },
]

const defaultPageUrl: PageUrlFunction = ({ slug }) => (slug === 'home' ? '/' : `/${slug}`)

const resolveBreakpoints = (breakpoints: PreviewBreakpoint[]): PreviewBreakpoint[] => {
  expectArray(
    'preview.breakpoints',
    breakpoints,
    "Pass [] for Fit only, or [{ label: 'Tablet', width: 768, height: 1024 }].",
  )
  const example = "Example: { label: 'Tablet', width: 768, height: 1024 }."
  const labels: string[] = []
  for (const [index, breakpoint] of breakpoints.entries()) {
    const at = `preview.breakpoints[${index}]`
    rejectUnknownKeys(at, expectObject(at, breakpoint, example), validKeys.breakpoint)
    expectNonEmptyString(`${at}.label`, breakpoint.label, example)
    if (labels.includes(breakpoint.label)) {
      throw optionError(
        `${at}.label`,
        `"${breakpoint.label}" is used twice`,
        'Give each breakpoint its own label.',
      )
    }
    labels.push(breakpoint.label)
    if (!isPositiveInteger(breakpoint.width) || !isPositiveInteger(breakpoint.height)) {
      throw optionError(at, 'width and height must be positive whole numbers', example)
    }
  }
  return breakpoints
}

/** `url` with `draft=1` in its query. Not parsed as a URL, so a relative one stays as written. */
const withDraftParam = (url: string): string => {
  const [beforeHash = '', ...hash] = url.split('#')
  const [address = '', ...query] = beforeHash.split('?')
  const params = new URLSearchParams(query.join('?'))
  params.set('draft', '1')
  return [`${address}?${params}`, ...hash].join('#')
}

export const resolvePreview = (preview: PreviewOptions | undefined): ResolvedOptions['preview'] => {
  if (preview === undefined) {
    return { breakpoints: defaultBreakpoints, draftUrl: null, url: null }
  }
  rejectUnknownKeys(
    'preview',
    expectObject('preview', preview, 'Pass { url, draftUrl, breakpoints }.'),
    validKeys.preview,
  )
  if (preview.url !== undefined && typeof preview.url !== 'function') {
    throw optionError(
      'preview.url',
      `expected a function, received ${kindOf(preview.url)}`,
      'Pass ({ slug, locale }) => string.',
    )
  }
  if (preview.draftUrl !== undefined && typeof preview.draftUrl !== 'function') {
    throw optionError(
      'preview.draftUrl',
      `expected a function, received ${kindOf(preview.draftUrl)}`,
      'Pass ({ slug, locale }) => string.',
    )
  }
  const { url } = preview
  if (preview.draftUrl !== undefined && url === undefined) {
    throw optionError('preview.draftUrl', 'set without preview.url', 'Set preview.url too.')
  }
  return {
    breakpoints:
      preview.breakpoints === undefined
        ? defaultBreakpoints
        : resolveBreakpoints(preview.breakpoints),
    draftUrl: preview.draftUrl ?? (url ? (args) => withDraftParam(url(args)) : null),
    url: url ?? null,
  }
}

export const resolveLinks = (links: LinksOptions | undefined): ResolvedOptions['links'] => {
  if (links === undefined) {
    return { extra: null, pageUrl: defaultPageUrl }
  }
  rejectUnknownKeys(
    'links',
    expectObject('links', links, 'Pass { pageUrl, extra }.'),
    validKeys.links,
  )
  const { extra, pageUrl } = links
  if (pageUrl !== undefined && typeof pageUrl !== 'function') {
    throw optionError(
      'links.pageUrl',
      `expected a function, received ${kindOf(pageUrl)}`,
      'Pass ({ slug, locale }) => string.',
    )
  }
  if (extra !== undefined && typeof extra !== 'function') {
    throw optionError(
      'links.extra',
      `expected a function, received ${kindOf(extra)}`,
      'Pass ({ locale, req }) => [{ label, url }].',
    )
  }
  return { extra: extra ?? null, pageUrl: pageUrl ?? defaultPageUrl }
}

export const resolveHooks = (hooks: HooksOptions | undefined): ResolvedHooks => {
  if (hooks === undefined) {
    return { afterPublish: null }
  }
  rejectUnknownKeys(
    'hooks',
    expectObject('hooks', hooks, 'Pass { afterPublish }.'),
    validKeys.hooks,
  )
  const { afterPublish } = hooks
  if (afterPublish !== undefined && typeof afterPublish !== 'function') {
    throw optionError(
      'hooks.afterPublish',
      `expected a function, received ${kindOf(afterPublish)}`,
      'Pass ({ kind, slug, locales, sha, req }) => void.',
    )
  }
  return { afterPublish: afterPublish ?? null }
}

export const resolveMedia = (media: MediaOptions = {}): ResolvedOptions['media'] => {
  rejectUnknownKeys(
    'media',
    expectObject('media', media, 'Pass { dir, publicPath, maxBytes, maxWidth }.'),
    validKeys.media,
  )
  const {
    dir = defaults.mediaDir,
    maxBytes = defaults.mediaMaxBytes,
    maxWidth = defaults.mediaMaxWidth,
    publicPath = defaults.mediaPublicPath,
  } = media
  if (typeof publicPath !== 'string' || !publicPath.startsWith('/') || publicPath.endsWith('/')) {
    const problem =
      typeof publicPath === 'string' && publicPath.startsWith('/')
        ? `"${publicPath}" must not end with /`
        : `${describe(publicPath)} must start with /`
    throw optionError('media.publicPath', problem, "Example: '/content-media'.")
  }
  return {
    dir: contentFolder('media.dir', dir),
    maxBytes: expectPositiveInteger('media.maxBytes', maxBytes, 'Example: 10485760 for 10 MB.'),
    maxWidth: expectPositiveInteger('media.maxWidth', maxWidth, 'Example: 2400.'),
    publicPath,
  }
}

const MIN_SECRET_LENGTH = 16

export const resolveSchedule = (schedule: ScheduleOptions | undefined): null | ScheduleOptions => {
  if (schedule === undefined) {
    return null
  }
  rejectUnknownKeys(
    'schedule',
    expectObject('schedule', schedule, 'Pass { secret }.'),
    validKeys.schedule,
  )
  const { secret } = schedule
  if (typeof secret !== 'string' || secret.length < MIN_SECRET_LENGTH) {
    // The length only: an error may end up in a log, where a secret must not.
    const problem =
      typeof secret === 'string'
        ? `expected at least ${MIN_SECRET_LENGTH} characters, received ${secret.length}`
        : `expected a string, received ${kindOf(secret)}`
    throw optionError('schedule.secret', problem, 'Generate one with openssl rand -hex 32.')
  }
  return { secret }
}

const isLabelMap = (value: unknown): value is Record<string, string> =>
  isObject(value) &&
  Object.keys(value).length > 0 &&
  Object.values(value).every((label) => typeof label === 'string' && label.trim() !== '')

const resolveNavText = (
  option: 'group' | 'label',
  value: unknown,
): string | Record<string, string> => {
  if (value === undefined) {
    return defaults[option]
  }
  if ((typeof value === 'string' && value.trim() !== '') || isLabelMap(value)) {
    return value
  }
  throw optionError(
    `admin.${option}`,
    `expected a non-empty string or an object of strings per language, received ${describe(value)}`,
    "Example: 'Pages' or { en: 'Pages', de: 'Seiten' }.",
  )
}

export const resolveAdmin = (admin: AdminOptions | undefined): ResolvedOptions['admin'] => {
  if (admin !== undefined) {
    rejectUnknownKeys(
      'admin',
      expectObject('admin', admin, 'Pass { group, label }.'),
      validKeys.admin,
    )
  }
  return {
    group: resolveNavText('group', admin?.group),
    label: resolveNavText('label', admin?.label),
  }
}
