import path from 'node:path'

import type { PayloadRequest } from 'payload'

import { findFieldRuleViolation } from './fieldRules.js'
import { SLUG_PATTERN, TOKEN_PATTERN } from './shared/constants.js'
import { dataFields } from './shared/fields.js'
import { interfaceNameOf } from './shared/interfaceName.js'
import { DRAFTS_FOLDER } from './shared/layout.js'
import { isObject, kindOf } from './shared/objects.js'
import { isTheme, pageHasTheme, type ResolvedTheme, type ThemeOption } from './shared/theme.js'
import type {
  Author,
  DocumentKind,
  GlobalDefinition,
  PageDefinition,
  PreviewBreakpoint,
  SectionDefinition,
  Theme,
} from './types.js'

export { pageHasTheme }
export type { ThemeOption }

export type AccessAction = 'edit' | 'publish' | 'read'

/**
 * `kind` says whether `page` is a page or a global. `page` is null for the list and media
 * checks, which are not tied to one page or global; `kind` then names the kind asked, and the
 * media checks ask for both (one yes is enough).
 */
export type AccessArgs = {
  action: AccessAction
  kind: DocumentKind
  page: GlobalDefinition | null | PageDefinition
  req: PayloadRequest
}

export type AccessFunction = (args: AccessArgs) => boolean | Promise<boolean>

export type PreviewUrlFunction = (args: { locale: null | string; slug: string }) => string

/**
 * The commit author of an editor's change, or null to commit as the token's owner. Also stored in
 * a scheduled draft as the author of its publish commit.
 */
export type CommitAuthorFunction = (args: { user: PayloadRequest['user'] }) => Author | null

/** Called with the page or global that was published; see `HooksOptions.afterPublish`. */
export type AfterPublishArgs = {
  kind: DocumentKind
  /** The configured locale codes; null without localization. */
  locales: null | string[]
  req: PayloadRequest
  /** The sha of the commit on GitHub; null for local files. */
  sha: null | string
  slug: string
}

export type AfterPublishFunction = (args: AfterPublishArgs) => Promise<void> | void

/** A GitHub token, or a function that returns one. */
export type GitHubTokenOption = (() => Promise<string> | string) | string

export type GitHubOptions = {
  /**
   * REST API base, for GitHub Enterprise Server (`https://<host>/api/v3`). An `https://` URL, or
   * `http://` on localhost; a trailing `/` is dropped. Defaults to `https://api.github.com`.
   */
  apiUrl?: string
  /**
   * Commit author of each change. Defaults to the editor's name and email; return null to keep
   * editors' emails out of a public repo's history.
   */
  author?: CommitAuthorFunction
  /** Live branch; commits go here. Defaults to `main`. */
  branch?: string
  /** Site folder inside the repo, for monorepos. Defaults to the repo root. */
  dir?: string
  /** The repo as `owner/name`. */
  repo: string
  /**
   * Starts the message of commits that change nothing on the site (drafts, scheduling, images)
   * with `[skip ci]`, so hosts that honor it do not rebuild. Defaults to `true`.
   */
  skipCi?: boolean
  /**
   * A token with Contents read and write on the repo, or a function that returns one (GitHub App
   * installation tokens). The function runs once per request to the plugin and once per
   * publish-due run; it caches and refreshes the token itself. A token is visible ASCII without
   * spaces or line breaks. One that throws or returns an empty or malformed value fails the
   * request with a `github-auth` error.
   */
  token: GitHubTokenOption
}

export type HooksOptions = {
  /**
   * Runs after each page or global is published (the Publish action, and every document of a
   * publish-due run), for on-demand revalidation or notifications. Awaited; a throw is logged
   * with `payload.logger.error` and does not fail the publish. Defaults to none.
   */
  afterPublish?: AfterPublishFunction
}

export type PreviewOptions = {
  /**
   * Screen sizes offered above the live preview, besides Fit; `[]` for Fit only. Defaults to
   * Desktop 1440x900, Tablet 768x1024 and Mobile 375x667.
   */
  breakpoints?: PreviewBreakpoint[]
  /**
   * Where the saved draft of a page is shown, opened from the preview toolbar's new-window
   * button; may be relative. `locale` is null without localization. Defaults to `url` with
   * `draft=1` added to its query. Needs `loadDraft` (from the `/server` export) on the site.
   */
  draftUrl?: PreviewUrlFunction
  /**
   * Where the live preview loads the page; may be relative. `locale` is null without
   * localization. Defaults to no preview.
   */
  url?: PreviewUrlFunction
}

/** One entry of the link field's URL picker. */
export type LinkTarget = {
  label: string
  /** A path, `#anchor`, http(s), mailto: or tel: URL. */
  url: string
}

export type PageUrlFunction = (args: { locale: null | string; slug: string }) => string

export type LinksExtraFunction = (args: {
  locale: null | string
  req: PayloadRequest
}) => LinkTarget[] | Promise<LinkTarget[]>

export type LinksOptions = {
  /** More entries for the URL picker, such as blog posts or other routes. Defaults to none. */
  extra?: LinksExtraFunction
  /** Path of each page, offered in the URL picker. Defaults to `/` for `home` and `/<slug>` otherwise. */
  pageUrl?: PageUrlFunction
}

export type MediaOptions = {
  /** Uploaded images, relative to the root. Defaults to `public/content-media`. */
  dir?: string
  /** Largest accepted upload in bytes. Defaults to `10485760` (10 MB). */
  maxBytes?: number
  /** Uploaded images wider than this many pixels are scaled down to it. Defaults to `2400`. */
  maxWidth?: number
  /** URL prefix the site serves the images from. Defaults to `/content-media`. */
  publicPath?: string
}

export type ScheduleOptions = {
  /** Bearer token the scheduler sends to `/api/git-pages/publish-due`; 16 or more characters. */
  secret: string
}

export type AdminOptions = {
  /** Sidebar group of the page list link, or one per admin language. Defaults to `Website`. */
  group?: string | Record<string, string>
  /** Sidebar link and title of the page list, or one per admin language. Defaults to `Pages`. */
  label?: string | Record<string, string>
}

export type GitPagesOptions = {
  /**
   * Narrows who may read, edit (save or discard drafts, upload images) or publish (publish,
   * schedule, unschedule) each page and global. Publishing and scheduling save the posted content,
   * so they need edit as well. Checked after the default: a user of the admin
   * user collection that passes its `access.admin`. Defaults to every such user.
   */
  access?: AccessFunction
  /** Admin panel texts. */
  admin?: AdminOptions
  /** Page files, relative to the root. Defaults to `content/pages`. */
  contentDir?: string
  /** Functions the plugin calls. */
  hooks?: HooksOptions
  /** Link URL picker: where the pages live, and more entries. */
  links?: LinksOptions
  /** Turns the plugin's behaviour off; its collection, views and import-map entries stay registered. Defaults to `false`. */
  disabled?: boolean
  /**
   * Save pages and images as commits to a GitHub repo instead of local files. Under `next dev`
   * (`NODE_ENV` is `development`) they are saved as local files anyway, and `token` may be empty.
   * Defaults to local files.
   */
  github?: GitHubOptions
  /**
   * Site-wide content such as menus and footers: like a page, built from sections, but with no
   * URL of its own. Slugs are unique among globals and pages. Defaults to none.
   */
  globals?: GlobalDefinition[]
  /** Global files, relative to the root. Defaults to `content/globals`. */
  globalsDir?: string
  /** Uploaded images. */
  media?: MediaOptions
  /** Editable pages and their sections. */
  pages: PageDefinition[]
  /** Live preview. Defaults to no preview URL and the standard breakpoints. */
  preview?: PreviewOptions
  /**
   * The site's folder, absolute: the base for `contentDir` and `media.dir` on local storage, and
   * where `loadPage` and `loadGlobal` read live files, also with `github`. Defaults to
   * `process.cwd()` at request time.
   */
  rootDir?: string
  /** Lets editors schedule changes. Defaults to scheduling off. */
  schedule?: ScheduleOptions
  /** Section types the pages are built from. */
  sections: SectionDefinition[]
  /**
   * Gives every page a light/dark setting, switched at the top of the editor; `true` means
   * `{ defaultValue: 'light' }`. Defaults to off; a page can opt out with `pages[].theme`.
   */
  theme?: ThemeOption
}

export type ResolvedHooks = { afterPublish: AfterPublishFunction | null }

export type ResolvedGitHubOptions = Required<Omit<GitHubOptions, 'author'>> & {
  author: CommitAuthorFunction | null
}

/** A global with its preview page filled in. */
export type ResolvedGlobal = GlobalDefinition & { previewPage: string }

/** Stored on `config.custom.gitPages`. */
export type ResolvedOptions = {
  access: AccessFunction | null
  admin: { group: string | Record<string, string>; label: string | Record<string, string> }
  contentDir: string
  disabled: boolean
  github: null | ResolvedGitHubOptions
  globals: ResolvedGlobal[]
  globalsDir: string
  hooks: ResolvedHooks
  links: { extra: LinksExtraFunction | null; pageUrl: PageUrlFunction }
  media: { dir: string; maxBytes: number; maxWidth: number; publicPath: string }
  pages: PageDefinition[]
  preview: {
    breakpoints: PreviewBreakpoint[]
    draftUrl: null | PreviewUrlFunction
    url: null | PreviewUrlFunction
  }
  rootDir: null | string
  schedule: null | ScheduleOptions
  sections: SectionDefinition[]
  theme: ResolvedTheme
}

export const optionError = (option: string, problem: string, fix: string): Error =>
  new Error(`[@dsfiguer/payload-git-pages] ${option}: ${problem}. ${fix}`)

const defaultBreakpoints: PreviewBreakpoint[] = [
  { height: 900, label: 'Desktop', width: 1440 },
  { height: 1024, label: 'Tablet', width: 768 },
  { height: 667, label: 'Mobile', width: 375 },
]

const defaultPageUrl: PageUrlFunction = ({ slug }) => (slug === 'home' ? '/' : `/${slug}`)

const defaults = {
  apiUrl: 'https://api.github.com',
  branch: 'main',
  contentDir: 'content/pages',
  globalsDir: 'content/globals',
  group: 'Website',
  label: 'Pages',
  mediaDir: 'public/content-media',
  mediaMaxBytes: 10 * 1024 * 1024,
  mediaMaxWidth: 2400,
  mediaPublicPath: '/content-media',
  skipCi: true,
}

const validKeys = {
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
    'theme',
  ],
  links: ['extra', 'pageUrl'],
  page: ['label', 'reorder', 'sections', 'slug', 'theme'],
  preview: ['breakpoints', 'draftUrl', 'url'],
  schedule: ['secret'],
  section: ['fields', 'interfaceName', 'label', 'slug', 'summaryField'],
  sectionReference: ['id', 'type'],
  theme: ['defaultValue'],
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
const rejectUnknownKeys = (where: string, input: object, valid: readonly string[]): void => {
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

const describe = (value: unknown): string =>
  typeof value === 'string' ? JSON.stringify(value) : kindOf(value)

const expectObject = (where: string, value: unknown, fix: string): object => {
  if (!isObject(value)) {
    throw optionError(where, `expected an object, received ${kindOf(value)}`, fix)
  }
  return value
}

const expectArray = (where: string, value: unknown, fix: string): void => {
  if (!Array.isArray(value)) {
    throw optionError(where, `expected an array, received ${kindOf(value)}`, fix)
  }
}

const expectNonEmptyString = (where: string, value: unknown, fix: string): void => {
  if (typeof value !== 'string' || value.trim() === '') {
    throw optionError(where, `expected a non-empty string, received ${describe(value)}`, fix)
  }
}

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0

const expectPositiveInteger = (where: string, value: unknown, fix: string): number => {
  if (!isPositiveInteger(value)) {
    const received = typeof value === 'number' ? String(value) : describe(value)
    throw optionError(where, `expected a positive whole number, received ${received}`, fix)
  }
  return value
}

const SLUG_FIX = 'Use lowercase letters, digits and -.'

const expectSlug = (where: string, value: unknown): string => {
  if (typeof value !== 'string') {
    throw optionError(where, `expected a string, received ${kindOf(value)}`, SLUG_FIX)
  }
  if (!SLUG_PATTERN.test(value)) {
    throw optionError(where, `"${value}" is invalid`, SLUG_FIX)
  }
  return value
}

/** A relative path inside the folder, without `.` segments and trailing slashes. */
const relativePath = (where: string, value: unknown, allowEmpty: boolean): string => {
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
const contentFolder = (where: string, value: unknown): string => {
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

/** The rules of `git check-ref-format` that matter for a branch name, plus no `refs/` prefix. */
const isValidBranchName = (name: string): boolean =>
  name !== '' &&
  name !== '@' &&
  !name.startsWith('refs/') &&
  !name.startsWith('/') &&
  !name.endsWith('/') &&
  !name.endsWith('.') &&
  !name.includes('//') &&
  !name.includes('..') &&
  !name.includes('@{') &&
  // oxlint-disable-next-line no-control-regex
  !/[\x00-\x20\x7f~^:?*[\\]/.test(name) &&
  name.split('/').every((part) => !part.startsWith('.') && !part.endsWith('.lock'))

const resolveSections = (sections: GitPagesOptions['sections']): SectionDefinition[] => {
  expectArray('sections', sections, 'Define at least one section type.')
  if (sections.length === 0) {
    throw optionError('sections', 'expected a non-empty array', 'Define at least one section type.')
  }
  const slugs: string[] = []
  const slugByInterfaceName = new Map<string, string>()
  sections.forEach((section, index) => {
    const at = `sections[${index}]`
    rejectUnknownKeys(
      at,
      expectObject(at, section, 'Pass { slug, label, fields }.'),
      validKeys.section,
    )
    const slug = expectSlug(`${at}.slug`, section.slug)
    if (slugs.includes(slug)) {
      throw optionError(
        `${at}.slug`,
        `"${slug}" is used twice`,
        'Give each section type its own slug.',
      )
    }
    slugs.push(slug)
    const where = `sections.${slug}`
    expectNonEmptyString(`${where}.label`, section.label, 'Name the section type for editors.')
    expectArray(`${where}.fields`, section.fields, 'Pass an array of Payload fields.')
    const violation = findFieldRuleViolation(section.fields)
    if (violation) {
      throw optionError(`${where}.fields.${violation.path}`, violation.problem, violation.fix)
    }
    if (section.interfaceName !== undefined) {
      expectNonEmptyString(
        `${where}.interfaceName`,
        section.interfaceName,
        'Pass the name of the generated TypeScript interface.',
      )
    }
    const interfaceName = interfaceNameOf(section)
    const sameNameSlug = slugByInterfaceName.get(interfaceName)
    if (sameNameSlug !== undefined) {
      throw optionError(
        `${where}.interfaceName`,
        `"${interfaceName}" is also the interface name of section type "${sameNameSlug}"`,
        'Set a different interfaceName on one of them.',
      )
    }
    slugByInterfaceName.set(interfaceName, slug)
    if (section.summaryField !== undefined) {
      const names = dataFields(section.fields).map(({ name }) => name)
      if (!names.includes(section.summaryField)) {
        throw optionError(
          `${where}.summaryField`,
          `no top-level field ${describe(section.summaryField)}`,
          `Use one of: ${names.join(', ')}.`,
        )
      }
    }
  })
  return sections
}

/**
 * A section id is a path segment in Payload's form state. One that reads as a number (`2024`, `1e3`)
 * would be taken for a row index there, and every section's values would be lost.
 */
const expectSectionId = (where: string, value: unknown): string => {
  const id = expectSlug(where, value)
  if (!Number.isNaN(Number(id))) {
    throw optionError(
      where,
      `"${id}" reads as a number, which Payload's forms take for a row of a list`,
      `Add a word, such as "section-${id}".`,
    )
  }
  return id
}

const resolveSectionReferences = (
  where: string,
  references: readonly { id: string; type: string }[],
  sectionSlugs: readonly string[],
  owner: 'global' | 'page',
): void => {
  expectArray(`${where}.sections`, references, 'Pass an array of { id, type }.')
  const ids: string[] = []
  references.forEach((reference, referenceIndex) => {
    const referenceAt = `${where}.sections[${referenceIndex}]`
    rejectUnknownKeys(
      referenceAt,
      expectObject(referenceAt, reference, 'Pass { id, type }.'),
      validKeys.sectionReference,
    )
    const id = expectSectionId(`${referenceAt}.id`, reference.id)
    if (ids.includes(id)) {
      throw optionError(
        `${where}.sections`,
        `section id "${id}" is used twice`,
        `Give each section ${owner === 'page' ? 'on a page' : 'in a global'} its own id.`,
      )
    }
    ids.push(id)
    if (!sectionSlugs.includes(reference.type)) {
      throw optionError(
        `${where}.sections.${id}.type`,
        `no section type ${describe(reference.type)}`,
        `Use one of: ${sectionSlugs.join(', ')}.`,
      )
    }
  })
}

const expectReorder = (where: string, reorder: unknown): void => {
  if (reorder !== undefined && typeof reorder !== 'boolean') {
    throw optionError(
      `${where}.reorder`,
      `expected a boolean, received ${kindOf(reorder)}`,
      'Pass false to keep the order of sections, or leave it out.',
    )
  }
}

const resolvePages = (
  pages: GitPagesOptions['pages'],
  sectionSlugs: readonly string[],
  theme: ResolvedTheme,
): PageDefinition[] => {
  expectArray('pages', pages, 'Define at least one page.')
  if (pages.length === 0) {
    throw optionError('pages', 'expected a non-empty array', 'Define at least one page.')
  }
  const slugs: string[] = []
  pages.forEach((page, index) => {
    const at = `pages[${index}]`
    rejectUnknownKeys(at, expectObject(at, page, 'Pass { slug, label, sections }.'), validKeys.page)
    const slug = expectSlug(`${at}.slug`, page.slug)
    if (slugs.includes(slug)) {
      throw optionError(`${at}.slug`, `"${slug}" is used twice`, 'Give each page its own slug.')
    }
    if (slug === 'id') {
      throw optionError(
        `${at}.slug`,
        '"id" is reserved for Payload\'s id field',
        'Choose another slug, such as "home".',
      )
    }
    slugs.push(slug)
    const where = `pages.${slug}`
    expectNonEmptyString(`${where}.label`, page.label, 'Name the page for editors.')
    if (page.theme !== undefined) {
      if (typeof page.theme !== 'boolean') {
        throw optionError(
          `${where}.theme`,
          `expected a boolean, received ${kindOf(page.theme)}`,
          'Pass true or false.',
        )
      }
      if (page.theme && theme === null) {
        throw optionError(
          `${where}.theme`,
          'the page turns theme on, but the theme option is off',
          'Set theme: true in the plugin options.',
        )
      }
    }
    expectReorder(where, page.reorder)
    resolveSectionReferences(where, page.sections, sectionSlugs, 'page')
  })
  return pages
}

const resolveGlobals = (
  globals: GitPagesOptions['globals'],
  sectionSlugs: readonly string[],
  pages: readonly PageDefinition[],
): ResolvedGlobal[] => {
  if (globals === undefined) {
    return []
  }
  expectArray('globals', globals, 'Pass [{ slug, label, sections }].')
  const pageSlugs = pages.map(({ slug }) => slug)
  const slugs: string[] = []
  return globals.map((global, index) => {
    const at = `globals[${index}]`
    rejectUnknownKeys(
      at,
      expectObject(at, global, 'Pass { slug, label, sections }.'),
      validKeys.global,
    )
    const slug = expectSlug(`${at}.slug`, global.slug)
    if (pageSlugs.includes(slug) || slugs.includes(slug)) {
      throw optionError(
        `${at}.slug`,
        `"${slug}" is used by a page or another global`,
        'Give each page and global its own slug.',
      )
    }
    if (slug === 'id') {
      throw optionError(
        `${at}.slug`,
        '"id" is reserved for Payload\'s id field',
        'Choose another slug, such as "header".',
      )
    }
    slugs.push(slug)
    const where = `globals.${slug}`
    expectNonEmptyString(`${where}.label`, global.label, 'Name the global for editors.')
    expectReorder(where, global.reorder)
    resolveSectionReferences(where, global.sections, sectionSlugs, 'global')
    if (global.previewPage !== undefined && !pageSlugs.includes(global.previewPage)) {
      throw optionError(
        `${where}.previewPage`,
        `no page ${describe(global.previewPage)}`,
        `Use one of: ${pageSlugs.join(', ')}.`,
      )
    }
    return { ...global, previewPage: global.previewPage ?? pageSlugs[0] ?? '' }
  })
}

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

const resolvePreview = (preview: PreviewOptions | undefined): ResolvedOptions['preview'] => {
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

const resolveTheme = (theme: unknown): ResolvedTheme => {
  if (theme === undefined || theme === false) {
    return null
  }
  if (theme === true) {
    return { defaultValue: 'light' }
  }
  if (!isObject(theme)) {
    throw optionError(
      'theme',
      `expected true, false or { defaultValue }, received ${kindOf(theme)}`,
      "Example: theme: { defaultValue: 'dark' }.",
    )
  }
  rejectUnknownKeys('theme', theme, validKeys.theme)
  const { defaultValue } = theme
  if (defaultValue !== undefined && !isTheme(defaultValue)) {
    throw optionError(
      'theme.defaultValue',
      `${describe(defaultValue)} is not a theme`,
      "Use 'light' or 'dark'.",
    )
  }
  const resolved: Theme = defaultValue ?? 'light'
  return { defaultValue: resolved }
}

const resolveLinks = (links: LinksOptions | undefined): ResolvedOptions['links'] => {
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

/** The API base without trailing slashes: an `https://` URL, or `http://` on localhost. */
const resolveApiUrl = (apiUrl: unknown): string => {
  const fix = 'Pass the API base, such as https://github.example.com/api/v3.'
  if (typeof apiUrl !== 'string') {
    throw optionError('github.apiUrl', `expected an https URL, received ${kindOf(apiUrl)}`, fix)
  }
  let parsed: null | URL = null
  try {
    parsed = new URL(apiUrl)
  } catch {
    // Not a URL; refused below.
  }
  const allowed =
    parsed !== null &&
    (parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && parsed.hostname === 'localhost')) &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.search === '' &&
    parsed.hash === ''
  if (!allowed) {
    // The value may carry user:password, so it is never printed as given.
    const received = parsed?.host
      ? JSON.stringify(`${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`)
      : 'a string that is not a URL'
    throw optionError('github.apiUrl', `expected an https URL, received ${received}`, fix)
  }
  return apiUrl.replace(/\/+$/, '')
}

const resolveHooks = (hooks: HooksOptions | undefined): ResolvedHooks => {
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

const resolveGitHub = (github: GitHubOptions | undefined): null | ResolvedGitHubOptions => {
  if (github === undefined) {
    return null
  }
  rejectUnknownKeys(
    'github',
    expectObject('github', github, 'Pass { repo, token }.'),
    validKeys.github,
  )
  const {
    apiUrl = defaults.apiUrl,
    author,
    branch = defaults.branch,
    dir = '',
    repo,
    skipCi = defaults.skipCi,
    token,
  } = github
  if (author !== undefined && typeof author !== 'function') {
    throw optionError(
      'github.author',
      `expected a function, received ${kindOf(author)}`,
      'Pass ({ user }) => ({ name, email }), or () => null to commit as the token owner.',
    )
  }
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw optionError(
      'github.repo',
      typeof repo === 'string'
        ? `"${repo}" is not owner/name`
        : `expected owner/name, received ${kindOf(repo)}`,
      "Example: 'acme/site'.",
    )
  }
  // `next dev` saves local files, and the payload CLI (migrate, generate:types) sets no NODE_ENV and
  // saves nothing. Neither needs the token.
  const needsToken = Boolean(process.env.NODE_ENV) && process.env.NODE_ENV !== 'development'
  const tokenFix = 'Pass a token with Contents read and write on the repo.'
  if (needsToken && typeof token !== 'function') {
    if (typeof token !== 'string') {
      throw optionError(
        'github.token',
        `expected a string or a function, received ${kindOf(token)}`,
        tokenFix,
      )
    }
    expectNonEmptyString('github.token', token, tokenFix)
    if (!TOKEN_PATTERN.test(token)) {
      throw optionError(
        'github.token',
        'the token has spaces, line breaks or other characters a token never has',
        tokenFix,
      )
    }
  }
  if (typeof branch !== 'string' || !isValidBranchName(branch)) {
    throw optionError(
      'github.branch',
      `${describe(branch)} is not a valid branch name`,
      "Pass a branch such as 'main', without a refs/ prefix.",
    )
  }
  if (typeof skipCi !== 'boolean') {
    throw optionError(
      'github.skipCi',
      `expected a boolean, received ${kindOf(skipCi)}`,
      'Pass true or false.',
    )
  }
  return {
    apiUrl: resolveApiUrl(apiUrl),
    author: author ?? null,
    branch,
    dir: relativePath('github.dir', dir, true),
    repo,
    skipCi,
    token,
  }
}

const resolveMedia = (media: MediaOptions = {}): ResolvedOptions['media'] => {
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

const resolveSchedule = (schedule: ScheduleOptions | undefined): null | ScheduleOptions => {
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

const resolveAdmin = (admin: AdminOptions | undefined): ResolvedOptions['admin'] => {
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
  const theme = resolveTheme(input.theme)
  const pages = resolvePages(input.pages, sectionSlugs, theme)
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
    theme,
  }
}
