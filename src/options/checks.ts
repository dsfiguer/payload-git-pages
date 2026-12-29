import { SLUG_PATTERN } from '../shared/constants.js'
import { DRAFTS_FOLDER } from '../shared/layout.js'
import { isObject, kindOf } from '../shared/objects.js'

export const optionError = (option: string, problem: string, fix: string): Error =>
  new Error(`[@dsfiguer/payload-git-pages] ${option}: ${problem}. ${fix}`)

export const validKeys: Record<
  | 'admin'
  | 'breakpoint'
  | 'github'
  | 'global'
  | 'hooks'
  | 'links'
  | 'media'
  | 'options'
  | 'page'
  | 'preview'
  | 'schedule'
  | 'section'
  | 'sectionReference',
  string[]
> = {
  admin: ['group', 'label'],
  breakpoint: ['height', 'label', 'width'],
  github: ['apiUrl', 'author', 'branch', 'dir', 'repo', 'skipCi', 'token'],
  global: ['label', 'previewPage', 'reorder', 'sections', 'slug'],
  hooks: ['afterPublish'],
  media: ['dir', 'maxBytes', 'maxWidth', 'publicPath'],
  options: [
    'access',
    'admin',
    'contentDir',
    'disabled',
    'github',
    'globals',
    'globalsDir',
    'hooks',
    'links',
    'media',
    'pages',
    'preview',
    'rootDir',
    'schedule',
    'sections',
  ],
  links: ['extra', 'pageUrl'],
  page: ['label', 'reorder', 'sections', 'slug'],
  preview: ['breakpoints', 'draftUrl', 'url'],
  schedule: ['secret'],
  section: ['fields', 'interfaceName', 'label', 'slug', 'summaryField'],
  sectionReference: ['id', 'type'],
}

/** Options of the previous API, so a rename gets a direct hint. */
const renamedOptions: Record<string, string> = {
  adminGroupLabel: 'admin.label',
  git: 'github',
  livePreviewURL: 'preview.url',
  maxImageSize: 'media.maxBytes',
  maxImageWidth: 'media.maxWidth',
  mediaDir: 'media.dir',
  mediaPublicPath: 'media.publicPath',
  previewBreakpoints: 'preview.breakpoints',
}

const editDistance = (from: string, to: string): number => {
  let previous = Array.from({ length: to.length + 1 }, (_, index) => index)
  for (let row = 1; row <= from.length; row++) {
    const current = [row]
    for (let column = 1; column <= to.length; column++) {
      const substitution = (previous[column - 1] ?? 0) + (from[row - 1] === to[column - 1] ? 0 : 1)
      current.push(
        Math.min((previous[column] ?? 0) + 1, (current[column - 1] ?? 0) + 1, substitution),
      )
    }
    previous = current
  }
  return previous[to.length] ?? 0
}

const closestName = (name: string, valid: readonly string[]): string | undefined => {
  let best: { candidate: string; distance: number } | undefined
  for (const candidate of valid) {
    const distance = editDistance(name.toLowerCase(), candidate.toLowerCase())
    if (!best || distance < best.distance) {
      best = { candidate, distance }
    }
  }
  return best && best.distance <= 2 ? best.candidate : undefined
}

/** Rejects keys not in `valid`; `where` is the object's path, '' for the options themselves. */
export const rejectUnknownKeys = (where: string, input: object, valid: readonly string[]): void => {
  for (const key of Object.keys(input)) {
    if (valid.includes(key)) {
      continue
    }
    const renamed = where === '' ? renamedOptions[key] : undefined
    const closest = renamed ?? closestName(key, valid)
    const list = `Valid options: ${valid.join(', ')}.`
    throw optionError(
      where ? `${where}.${key}` : key,
      'unknown option',
      closest ? `Did you mean "${closest}"? ${list}` : list,
    )
  }
}

export const describe = (value: unknown): string =>
  typeof value === 'string' ? JSON.stringify(value) : kindOf(value)

export const expectObject = (where: string, value: unknown, fix: string): object => {
  if (!isObject(value)) {
    throw optionError(where, `expected an object, received ${kindOf(value)}`, fix)
  }
  return value
}

export const expectArray = (where: string, value: unknown, fix: string): void => {
  if (!Array.isArray(value)) {
    throw optionError(where, `expected an array, received ${kindOf(value)}`, fix)
  }
}

export const expectNonEmptyString = (where: string, value: unknown, fix: string): void => {
  if (typeof value !== 'string' || value.trim() === '') {
    throw optionError(where, `expected a non-empty string, received ${describe(value)}`, fix)
  }
}

export const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

export const expectPositiveInteger = (where: string, value: unknown, fix: string): number => {
  if (!isPositiveInteger(value)) {
    const received = typeof value === 'number' ? String(value) : describe(value)
    throw optionError(where, `expected a positive whole number, received ${received}`, fix)
  }
  return value
}

const SLUG_FIX = 'Use lowercase letters, digits and -.'

export const expectSlug = (where: string, value: unknown): string => {
  if (typeof value !== 'string') {
    throw optionError(where, `expected a string, received ${kindOf(value)}`, SLUG_FIX)
  }
  if (!SLUG_PATTERN.test(value)) {
    throw optionError(where, `"${value}" is invalid`, SLUG_FIX)
  }
  return value
}

/** A relative path inside the folder, without `.` segments and trailing slashes. */
export const relativePath = (where: string, value: unknown, allowEmpty: boolean): string => {
  const fix = 'Remove leading / and any "..".'
  if (typeof value !== 'string') {
    throw optionError(where, `expected a string, received ${kindOf(value)}`, fix)
  }
  const segments = value.split(/[/\\]/)
  const inside =
    !/^(?:[/\\]|[A-Za-z]:)/.test(value) && !segments.includes('..') && !value.includes('\0')
  const cleaned = segments.filter((segment) => segment !== '' && segment !== '.').join('/')
  if (!inside || (cleaned === '' && !allowEmpty)) {
    throw optionError(where, `"${value}" must be a relative path inside the repo`, fix)
  }
  return cleaned
}

/** A folder of live files or images. Git ignores everything in a drafts folder, so none is inside one. */
export const contentFolder = (where: string, value: unknown): string => {
  const folder = relativePath(where, value, false)
  if (folder.split('/').includes(DRAFTS_FOLDER)) {
    throw optionError(
      where,
      `"${folder}" is in a ${DRAFTS_FOLDER} folder, which holds drafts only`,
      'Use a folder with another name.',
    )
  }
  return folder
}
