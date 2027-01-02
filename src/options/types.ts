import type { PayloadRequest } from 'payload'

import type {
  Author,
  DocumentKind,
  GlobalDefinition,
  PageDefinition,
  PreviewBreakpoint,
  SectionDefinition,
} from '../types.js'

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

/** A GitHub token, or a function that returns one; nothing or an empty value means there is none. */
export type GitHubTokenOption = (() => Promise<string | undefined> | string | undefined) | string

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
   * spaces or line breaks. Without a token, or with one GitHub refuses, the admin is view-only: it
   * shows the content files on the server, and everything that saves is off. Defaults to no token.
   */
  token?: GitHubTokenOption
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
}
