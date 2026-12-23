# Spec: @dsfiguer/payload-git-pages

Reference implementation: /home/zim/Projects/payload-git-pages (0.5.0, never published). Same behaviour and admin look; new structure. Audit: /run/user/1000/ppw/payload-git-pages/audit.md.

## 1. Name and purpose

- Package `@dsfiguer/payload-git-pages`, repo `dsfiguer/payload-git-pages`, public.
- Developers define page sections in code; editors fill them in a Payload admin editor with live preview; publishing writes `content/pages/<slug>.json`, committed to GitHub on a deployed site or written to disk locally. The site renders from those files, never from the database.

## 2. Config options

Plugin function `gitPages(options)`. Unknown keys are rejected with a "Did you mean" hint, at every level.

| Option                  | Type                                                           | Default                                           | What it does                                                                                                                                                                                                                                                                                                                             | Validation                                                                                                                                                                               |
| ----------------------- | -------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sections`              | `SectionDefinition[]`                                          | required                                          | Section types.                                                                                                                                                                                                                                                                                                                           | Non-empty array; slugs unique, `^[a-z0-9-]+$`; `fields` checked as in "Field rules".                                                                                                     |
| `pages`                 | `PageDefinition[]`                                             | required                                          | Editable pages and their sections.                                                                                                                                                                                                                                                                                                       | Non-empty array; slugs unique, `^[a-z0-9-]+$`; section ids unique per page, `^[a-z0-9-]+$`; each `type` is a section slug; `label` non-empty string.                                     |
| `preview.url`           | `({ slug, locale }) => string`                                 | no preview                                        | Live preview URL; may be relative. `locale` is `null` without localization.                                                                                                                                                                                                                                                              | Function.                                                                                                                                                                                |
| `preview.draftUrl`      | `({ slug, locale }) => string`                                 | `preview.url` with `draft=1` added to its query   | URL of the saved-draft view of a page, opened from the preview toolbar.                                                                                                                                                                                                                                                                  | Function.                                                                                                                                                                                |
| `preview.breakpoints`   | `{ label, width, height }[]`                                   | Desktop 1440×900, Tablet 768×1024, Mobile 375×667 | Sizes offered above the preview besides Fit; `[]` for Fit only.                                                                                                                                                                                                                                                                          | Labels non-empty and unique; width and height positive integers.                                                                                                                         |
| `github`                | `{ repo, token, apiUrl?, branch?, dir?, skipCi?, author? }`    | local files                                       | Save as commits to GitHub instead of local files.                                                                                                                                                                                                                                                                                        | `repo` is `owner/name`; `token` a non-empty string or a function.                                                                                                                                        |
| `github.token`          | `string \| (() => string \| Promise<string>)`                  | required                                          | Token with Contents read and write. A function (GitHub App installation tokens) is called once per request to the plugin and once per publish-due run; it caches and refreshes the token itself. | String non-empty. A function that throws or returns an empty value is the `github-auth` error; the cause is logged, never the token. |
| `github.apiUrl`         | `string`                                                       | `https://api.github.com`                          | REST API base, for GitHub Enterprise Server (`https://<host>/api/v3`). | Absolute `https://` URL (or `http://` on localhost); trailing `/` trimmed. |
| `github.branch`         | `string`                                                       | `main`                                            | Live branch; commits go here.                                                                                                                                                                                                                                                                                                            | Non-empty, valid git ref name, no leading `refs/`.                                                                                                                                       |
| `github.dir`            | `string`                                                       | `''`                                              | Site folder inside the repo (monorepos).                                                                                                                                                                                                                                                                                                 | Relative, no `..`, no leading `/`; trailing `/` trimmed.                                                                                                                                 |
| `github.author`         | `({ user }) => { name, email } \| null`                        | the editor's name and email                       | Commit author of an editor's change; `null` commits as the token's owner. Also stored in a draft file as the author of its scheduled publish.                                                                                                                                                                                            | Function, called only for writes; a returned author needs a non-empty `name` and `email`. A bad return or a throw logs a warning and commits as the token's owner.                       |
| `github.skipCi`         | `boolean`                                                      | `true`                                            | Prefix `[skip ci]` on commits that don't change the site.                                                                                                                                                                                                                                                                                | Boolean.                                                                                                                                                                                 |
| `hooks.afterPublish`    | `({ kind, slug, locales, sha, req }) => void \| Promise<void>` | none                                              | Runs after each page or global is published (Publish, and every document of a publish-due run), for on-demand revalidation or notifications. `kind` is `page` or `global`; `locales` the configured locale codes or `null` without localization; `sha` the commit sha on GitHub, `null` on local files. Awaited; a throw is logged with `payload.logger.error` and does not fail the publish. | Function. |
| `rootDir`               | `string`                                                       | `process.cwd()` at request time                   | Base for `contentDir` and `media.dir` on local storage.                                                                                                                                                                                                                                                                                  | Absolute path.                                                                                                                                                                           |
| `contentDir`            | `string`                                                       | `content/pages`                                   | Page files, relative to the root.                                                                                                                                                                                                                                                                                                        | Relative, no `..`, not empty.                                                                                                                                                            |
| `media.dir`             | `string`                                                       | `public/content-media`                            | Uploaded images, relative to the root.                                                                                                                                                                                                                                                                                                   | Relative, no `..`, not empty.                                                                                                                                                            |
| `media.publicPath`      | `string`                                                       | `/content-media`                                  | URL prefix the site serves images from.                                                                                                                                                                                                                                                                                                  | Starts with `/`, no trailing `/`.                                                                                                                                                        |
| `media.maxBytes`        | `number`                                                       | `10485760`                                        | Largest accepted upload.                                                                                                                                                                                                                                                                                                                 | Positive integer.                                                                                                                                                                        |
| `media.maxWidth`        | `number`                                                       | `2400`                                            | Wider uploads are scaled down.                                                                                                                                                                                                                                                                                                           | Positive integer.                                                                                                                                                                        |
| `schedule.secret`       | `string`                                                       | scheduling off                                    | Enables scheduling; bearer token for the publish-due endpoint.                                                                                                                                                                                                                                                                           | String, at least 16 characters.                                                                                                                                                          |
| `access`                | `({ action, kind, page, req }) => boolean \| Promise<boolean>` | admin users                                       | Narrows who may `read`, `edit` or `publish` each page and global. `kind` is `'page'` or `'global'`; `page` is the page's or global's definition, or `null` for list and media checks (media and link targets are allowed when either kind is). Publishing and scheduling need `edit` as well as `publish`; unscheduling needs `publish`. | Function.                                                                                                                                                                                |
| `admin.groupLabel`      | `string \| Record<string, string>`                             | `Site pages`                                      | Label of the sidebar link to the page list (per-language object allowed).                                                                                                                                                                                                                                                                | Non-empty.                                                                                                                                                                               |
| `theme`                 | `boolean \| { defaultValue?: 'light' \| 'dark' }`              | off                                               | Gives every page a light/dark setting, switched at the top of the editor. `true` means `{ defaultValue: 'light' }`.                                                                                                                                                                                                                      | Boolean or object; `defaultValue` is `light` or `dark`.                                                                                                                                  |
| `pages[].theme`         | `boolean`                                                      | follows `theme`                                   | Turns the page's light/dark setting off (or on, when `theme` is set) for one page.                                                                                                                                                                                                                                                       | Boolean; `true` needs the top-level `theme` option.                                                                                                                                      |
| `links.pageUrl`         | `({ slug, locale }) => string`                                 | `/` for `home`, `/<slug>` otherwise               | Path of each page, offered in link fields' URL picker. `locale` is `null` without localization.                                                                                                                                                                                                                                          | Function.                                                                                                                                                                                |
| `links.extra`           | `({ locale, req }) => LinkTarget[] \| Promise<LinkTarget[]>`   | none                                              | More entries for the URL picker (blog posts, other routes). `LinkTarget` is `{ label, url }`.                                                                                                                                                                                                                                            | Function; each returned entry needs a non-empty `label` and a `url` that passes the link rule.                                                                                           |
| `globals`               | `GlobalDefinition[]`                                           | none                                              | Site-wide content such as menus and footers: like a page, built from sections, but with no URL of its own. `GlobalDefinition` is `{ slug, label, sections, previewPage? }`.                                                                                                                                                              | Array; slugs `^[a-z0-9-]+$`, unique among globals and pages; section ids unique per global, `^[a-z0-9-]+$`; each `type` is a section slug; `label` non-empty; `previewPage` a page slug. |
| `globals[].previewPage` | `string`                                                       | first page                                        | The page shown in the live preview while the global is edited.                                                                                                                                                                                                                                                                           | A slug from `pages`.                                                                                                                                                                     |
| `globalsDir`            | `string`                                                       | `content/globals`                                 | Global files, relative to the root.                                                                                                                                                                                                                                                                                                      | Relative, no `..`, not empty; not `contentDir`, and neither folder is the other's `_drafts` folder.                                                                                      |
| `disabled`              | `boolean`                                                      | `false`                                           | Turn behaviour off.                                                                                                                                                                                                                                                                                                                      | Boolean.                                                                                                                                                                                 |

Changes from the old API: `git` → `github`; `livePreviewURL`/`previewBreakpoints` → `preview.url`/`preview.breakpoints`; `mediaDir`/`mediaPublicPath`/`maxImageSize`/`maxImageWidth` → `media.*`; `adminGroupLabel` → `admin.groupLabel`.

Field rules (checked at startup): `upload`, `relationship`, `join` and `blocks` with `blockReferences` throw. Allowed: text, textarea, email, number, code, json, date, point, checkbox, select, radio, richText, group, array, blocks (inline), row, collapsible, tabs, ui. Rich text without its own `editor` gets the config's editor minus id-storing features (upload, relationship, internal links).

Field helpers: `imageField({ name, label?, required?, localized?, admin? })`, `linkField({ name, label?, required?, localized? })` (URL must start with `/`, `#`, `http://`, `https://`, `mailto:` or `tel:`). The link URL input is a combobox: it lists every page (`links.pageUrl`) and `links.extra` entries, filtered as you type, and still accepts any URL.

## 3. Behaviour

Config changes:

- One hidden collection `git-pages-fields`: schema carrier for form state, validation and type generation. Never written to. One group per page, one field per section; section interfaces named `interfaceName` or PascalCase slug + `Section`.
- Admin views `/admin/site-pages` (list) and `/admin/site-pages/:slug` (editor), both `exact`.
- `afterNavLinks`: one "Site pages" link to the page list.
- Endpoints under `/api/git-pages`:
  - `GET /pages` list with status; `GET /pages/:slug` load (page, draft, shas, unknown content, status, last change).
  - `POST /pages/:slug/draft` save draft; `POST /pages/:slug/draft/discard`.
  - `POST /pages/:slug/publish` (`note?`, `expectedSha`, `expectedDraftSha`).
  - `POST /pages/:slug/schedule` (`publishAt`); `POST /pages/:slug/unschedule`.
  - `GET /pages/:slug/versions`; `GET /pages/:slug/versions/:sha`.
  - `GET /media` list; `POST /media` upload; `GET /media/:file` serve.
  - `GET|POST /publish-due` (bearer secret).
  - `GET /link-targets?locale=` returns `{ targets: [{ label, url, group: 'pages' | 'other' }] }` for the URL picker (read access to pages or to globals).
- JSON bodies must be sent as `application/json` (else `bad-request`) and uploads as `image/*` or `application/octet-stream` (else `bad-image`), so another site cannot post with an editor's cookie unless CORS allows it.
- i18n namespace `git-pages`, English shipped, host translations win.
- `config.custom.gitPages` holds no secrets the client can see (server-only `custom`).
- `disabled: true`: collection, views, nav component and import-map entries stay registered; endpoints answer 404 and the nav group is hidden; views show "Site pages are turned off".

Runtime (same as old unless noted):

- Storage port with two adapters: local (fs writes via temp+rename, git CLI for history and "Not committed", in-process write lock) and GitHub (Git Data API, ETag cache of at most 16 MB, conditional ref update, retry on non-fast-forward). Built once at init.
- Files: `<contentDir>/<slug>.json` live page; `<contentDir>/_drafts/<slug>.json` draft (with optional `publishAt` and `base` (the live file sha it was made from)). JSON stable: sorted keys, two-space indent, trailing newline. Localized values stored `{ "<locale>": value }`; array/block rows keep `id`; a hand-written row without one gets its index, with a suffix when another row has that id. Values of a locale that was removed from the config are ignored when read and kept in the file on save (a `json` field stored only for removed locales cannot be told apart from plain JSON and is read as is).
- Unchanged content is compared as parsed JSON, not as bytes: a live file a formatter rewrote (Prettier collapses short arrays) still counts as equal, so saving it removes the draft, publishing it writes no page file, and scheduling it is refused as nothing to schedule. A draft's `base` is the sha of the live content in the plugin's own format, so a reformat does not mark drafts stale or block scheduled ones as changed (for files the plugin wrote, it equals the file's blob sha).
- Concurrency: every write sends the blob shas it loaded; a mismatch answers 409 "This page was changed since you opened it."
- Save draft: no required-field check unless scheduled, but a `linkField` URL with a scheme other than http(s), mailto: or tel: (`javascript:`) is refused, also inside a rich text block, as the draft view renders it. Half-typed URLs save; publishing applies the full link rule. Publish: validate every locale with Payload's field engine and fallback rules; write page; remove draft; one commit whose message is the editor's note (max 200 chars, `[skip ci]`/`[ci skip]` stripped) or "Publish <label>". No-op publish writes nothing.
- Value-shape check (new): array/blocks values must be arrays, block rows of a known type, number, text, textarea, email, code, date, select and radio values not objects (lists of plain values pass with `hasMany`); enforced in the plugin so the floor is 3.49.
- Scheduling: a scheduled draft is validated when scheduled and on each save. publish-due publishes every due draft in one commit, re-validating each against the current config (new); invalid or live-file-changed drafts become Needs review.
- Scheduled times show in the viewer's time zone, with its name, in the editor and the list.
- Statuses: Published, Draft, Scheduled, Needs review, Unreadable (invalid JSON opens empty with a warning), Not committed (local only; not shown when git cannot be used, such as no git binary or a folder git refuses for its owner, as nobody can tell; the date of the file still is).
- Unknown sections and fields in the JSON are kept on save and listed in a notice.
- Publish dialog: a note or time the server refuses opens it again with what was typed and the reason; after any other failure the next opening has the same note and time, until the draft is discarded, a version is restored or the language is switched. Closing it returns focus to its button.
- Versions: newest 50 commits of the page file in Payload's versions table (saved, description, author, version ID, a "Current" pill on the newest). Opening one shows Payload's compare layout: "Comparing against" (default: the version before it; the oldest compares against the published page) and "Currently viewing" with Restore; old values left, new right, sections collapsible; a Preview sub-tab renders the version, without the saved-draft new-window link. Labels and values are worded in the admin's language, and images load through the admin's media route. Restore loads it into the editor without saving, and is off while a save runs. Cancelling a restored version asks first when it was edited since. A version older than the newest 50 can still be opened by its URL; the banner then shows no date.
- A successful answer that is not JSON (a proxy or sign-in page) is reported as an unexpected answer, not as a connection problem.
- The Content and SEO tabs switch with the arrow keys, Home and End.
- Focal point: set by a click, or moved with the arrow keys by 1% (10% with Shift).
- Images: JPEG, PNG, WebP, AVIF, GIF up to `media.maxBytes`; at most 64 megapixels, so a small file cannot claim more memory than the server has; scaled to `media.maxWidth`, metadata stripped via the config's `sharp` (animated stored as uploaded); content-hash file name; served by the admin route with nosniff and private cache; never deleted automatically.
- Leaving the editor with unsaved changes asks first: links, the language menu, reloads, and the browser's Back and Forward. Back and Forward use the Navigation API, as Next's router hears `popstate` first; browsers without it do not ask, and a second Back press without a click or key press in between leaves.
- Access: user of `admin.user` that passes its `access.admin`, then `access`. 401 without such a user; 403 when refused. Unreadable pages left out of the list.
- `[skip ci]` prefix on draft, schedule, unschedule, discard and image commits when `github.skipCi`. The README gives a recipe per host that skips builds by path (draft folders and media folder), for hosts that ignore `[skip ci]`; `dev/skipBuild.int.spec.ts` tests its Vercel and Netlify commands against the plugin's layout.
- Dropped: legacy `_scheduled/` migration.

Site exports (globals: see 3a):

- `@dsfiguer/payload-git-pages/site`: `getPage(page, sections, raw, { locale, localization }?)`, `seoMetadata(seo)`, `sectionAttrs(id)`. With `theme` on, `getPage` also returns `theme: 'light' | 'dark'` (the page's value, or the default).
- `@dsfiguer/payload-git-pages/site-client`: `useLivePage(initial, { allowedOrigins }?)`. Inside the editor's preview it also stops link clicks and form submissions from leaving the page and tells the editor, which shows the toast "The preview stays on this page. Open the site to follow links."
- Root: `gitPages`, `imageField`, `linkField`, types (`SectionDefinition`, `PageDefinition`, `PageContent`, `ImageValue`, `Seo`, `GitPagesOptions`, `GitPagesTranslations`, `AccessArgs`).

## 3a. Site-wide content (globals)

Owner, walkthrough round 2: menus and other site-wide content must be editable and localized like pages (option A).

- A global is edited exactly like a page: same editor, language switcher, draft, publish, schedule, versions, restore, image and link fields, unknown-content notice, statuses and 409 on stale shas. It has no SEO tab, no theme switch and no URL.
- Files: `<globalsDir>/<slug>.json` live, `<globalsDir>/_drafts/<slug>.json` draft. Same JSON format as pages, without `seo` and `theme`.
- Schema collection: one group per global beside the page groups; slugs are unique across pages and globals, so group names never clash.
- Admin: the list view shows pages, then a "Components" heading with the globals (owner, round 2) (hidden when there are none). The editor opens at `/admin/site-pages/:slug` for both.
- Endpoints: `/api/git-pages/globals/:slug/...` mirrors every `/pages/:slug/...` route (load, draft, discard, publish, schedule, unschedule, versions). `GET /pages` keeps listing pages; `GET /globals` lists globals with status. publish-due publishes due pages and globals in one commit.
- Link picker: globals are not offered (no URL).
- Live preview: the preview shows `preview.url({ slug: previewPage, locale })`. Preview messages name the document they are for (`{ kind: 'page' | 'global', slug }`); `useLivePage` takes page messages only, `useLiveGlobal` takes messages for its slug only. Section focus messages carry the same target, and the editor ignores focus for another document.
- Commit message default: "Publish <label>", as for pages.
- Site exports: `getGlobal(global, sections, raw, { locale, localization }?)` in `/site` returns `{ sections }`; `useLiveGlobal(slug, initial, { allowedOrigins }?)` in `/site-client`; `sectionAttrs(id, { global: slug }?)` marks a global's section for click-to-edit. Root exports `GlobalDefinition` and `GlobalContent`.
- Dev app: a `header` global ("Header menu") with one `menu` section: `items`, an array of `linkField({ name: 'link', localized: true, required: true })`. The site's header renders it in the visitor's language inside the themed page, replaces the hard-coded links, and updates live while the header is edited. Dev `links.pageUrl` adds `?locale=<code>` for non-default locales, so menu links keep the language.

## 3b. Saved-draft view

Owner, walkthrough round 2: the preview toolbar's open-in-new-window button shows the saved draft, not the live site.

- The toolbar button opens `preview.draftUrl({ slug, locale })` (for a global: its `previewPage`). Label "Open the saved draft in a new window"; title adds "Unsaved changes are not shown." The header's open button keeps opening the published page; label "Open the published page in a new window".
- Server export `@dsfiguer/payload-git-pages/server`: `loadDraft({ payload, headers, kind?, slug })` returns the saved draft's raw JSON (to pass to `getPage`/`getGlobal`), or `null` when there is no draft, no Payload user (`payload.auth({ headers })`), or the user fails the plugin's `read` access for that document. It reads through the plugin's storage, so on GitHub sites it fetches drafts from GitHub (drafts are committed with `[skip ci]` and are not in the deployed build). Storage errors (GitHub rate limit, auth, upstream) are thrown. The site keeps reading live files itself, so public requests never call GitHub.
- The site decides when to ask for drafts; the plugin's convention is the `draft=1` query param. In draft view the site loads drafts for the page and every global it shows, so a menu draft is visible on its preview page.
- Draft view responses must not be cached: the helper is for dynamic rendering only (documented).
- Dev app: the site page and header read live files and call `loadDraft` when `?draft=1`, and show a small "Draft preview" bar when a draft was shown.

## 3c. Workflow changes (review 2026-12-20, owner chose all recommendations)

- Item 7: `github.token` function and `github.apiUrl` (see section 2). The ETag cache key uses the hash of the token in use, so a refreshed token starts a fresh cache.
- Item 10: with `github`, before an image commit the plugin reads `.gitattributes` in the repo root and in every folder above the media file (ETag cached). If a rule whose attributes include `filter=lfs` matches the media file's repo path, the upload is refused with `lfs-tracked`. Patterns follow gitattributes rules (`*`, `**`, `?`, a pattern without `/` matches the basename at any depth, a leading `/` anchors it, a later file or line overrides an earlier one, `-filter`/`!filter` unsets, `[attr]` macros from the root file are expanded). POSIX classes such as `[[:alpha:]]` are not supported. Local files are unchanged: git's own LFS hooks handle them.
- Item 12: `hooks.afterPublish` (section 2).
- Item 11: a manual CI workflow `github-live.yml` (workflow_dispatch only) runs `test/github-live/*.spec.ts` against `vars.GIT_PAGES_LIVE_REPO` with `secrets.GIT_PAGES_LIVE_TOKEN` (fine-grained, Contents and Administration write on that repo only). It creates and deletes its own branches, protection and ruleset; checks branch-protected and ruleset refusals, a file over 1 MB, a slash branch name, the token function and `.gitattributes` LFS refusal. Skipped when the secret is missing. Never runs on push.
- Docs only (README recipes or troubleshooting): item 2 `content` branch for repos that require pull requests on main (merge by hand or an auto-merge workflow); item 6 gitignore `_drafts/` folders on local; item 8 renaming a section id or field (a one-off script over the JSON files); item 9 `loadDraft` needs Payload and its cookie on the site's host, split hosts show the live page; item 10 LFS refusal and how to exclude the media folder.

## 3d. Sections are connected to the site (owner, 2026-12-22)

Problem: the editor was built from the config alone, so an editor could fill in and publish a section that no page of the site shows, with nothing saying so. Rule: the admin offers a section for editing only when the site can show it.

### Part 1: typed components

- Root export `defineSection(section)`: returns the section unchanged, typed `SectionDefinition & { slug: '<literal>' }`. An array of such sections keeps the slugs in its type. A plain `SectionDefinition[]` keeps working for the plugin option.
- `/site-client` export `createSite<typeof sections>({ components, layout?, allowedOrigins? })`, called in the site's own `'use client'` file with a type-only import of the sections. Returns `{ Page, Global }`, client components the developer exports as separate constants. Payload's config never imports site components (they may import CSS and browser code, which breaks Payload's CLI).
- `components` has exactly one key per section slug. A missing key is a TypeScript error naming the slug; an unknown key is one too. If the slugs were widened to `string`, `components` does not type-check and the expected type spells out "Define each section with defineSection()".
- Each component gets `SectionComponentProps<Values>`: `{ attributes, id, section }`. `attributes` is `sectionAttrs(id)` (with the global's slug in a global), to spread on the root element; `section` is typed by the component itself with the generated section interface.
- `layout`, optional: a component given `{ children, content }` that wraps a page's sections, for the theme. `content` is the live content.

### Part 2: one renderer

- `Page` takes `{ children?, content, page }`, `Global` takes `{ content, global }`. They call `useLivePage` / `useLiveGlobal`, render the document's sections in order with their components, and skip a section with no component. `children` of `Page` go above the sections, inside `layout`.
- `/server` exports `loadPage({ payload, slug, locale?, draftHeaders? })` and `loadGlobal(...)`: `{ content, draftShown, page | global }`, or `null` for an unknown slug, so a route can answer `notFound()`. Pages, sections, folders, theme and localization come from the plugin's options on `payload.config`. The live file is read from disk under `rootDir`, else `process.cwd()`, also with `github` set: a public request never calls GitHub. No file: the defaults, with one logged warning if its folder is missing too. A file that is not JSON: an error naming the file. `locale` defaults to the default locale; an unknown one throws, listing the codes. With `draftHeaders` (the request's headers) the saved draft is shown to whoever `loadDraft` allows.
- `/server` exports the server components `<GitPage payload slug render={SitePage} locale? draftHeaders?>` (with `children`) and `<GitGlobal ... render={SiteGlobal}>`: load, then render. An unknown slug throws, listing the slugs.
- `getPage`, `getGlobal`, `useLivePage`, `useLiveGlobal`, `sectionAttrs` stay, for sites that render on their own.

### Part 3: the check in the admin

- New preview message, site to admin: `git-pages:connected` with `{ target: { kind, slug }, sectionIds }`. `Page` and `Global` send it for the sections they have a component for, also when a section is empty. It goes over the existing connection, with its origin checks, once connected and again on reconnect or change, including when a part of the page that reported goes away. Sites that render on their own call the `/site-client` hook `useConnectedSections({ kind, slug, sectionIds })`.
- The editor shows the form only once it knows. States:

| State | When | Editor |
|---|---|---|
| checking | from opening until an answer | "Checking the connection to the site…"; no fields; Save draft and Publish… off |
| connected | a message for this document | reported sections editable; the others hidden, with a banner naming them |
| not connected | the page loaded and did not report within 5 s, or no `preview.url` | notice with the cause and what to add; no fields; Publish… off; Save draft only for input typed while the page was editable |
| unreachable | the page did not load in 15 s, or the probe failed | editable, with a warning banner |

- A late message moves any state to connected. Both notices have a "Check again" button that reloads the preview frame. The preview frame stays mounted while checking, also with the preview hidden.
- Probe, run when the page loaded without a report: same origin, the browser fetches the preview URL; another origin, the server does, at `GET /api/git-pages/{pages,globals}/:slug/reachable?locale=`, using only the URL `preview.url` returns, never one sent by the client. It needs `read` access and has a 5 s timeout. Not reachable: a network error, a status of 400 or more except 404 and 410 (no such page, so not connected), or a redirect to another origin (a login page). The server follows same-origin redirects only, at most five. It answers `{ reachable }` only.
- Versions, Discard draft and Unschedule work in every state. Hidden sections keep their stored content, and are still validated on publish, as the config still defines them.
- The rule is an editor rule: the save endpoints do not check it, as only the browser sees the site.
- Not covered: a component that ignores a field, and whether the site uses the SEO tab or the theme.

## 4. Error messages

Option errors, form `[@dsfiguer/payload-git-pages] <option>: <problem>. <fix>`:

- `<key>: unknown option. Did you mean "<x>"? Valid options: …`
- `sections: expected a non-empty array. Define at least one section type.`
- `sections[<i>].slug: "<slug>" is used twice. Give each section type its own slug.`
- `sections[<i>].slug: "<slug>" is invalid. Use lowercase letters, digits and -.`
- `sections.<slug>.interfaceName: "<name>" is also the interface name of section type "<slug>". Set a different interfaceName on one of them.`
- `sections.<slug>.fields.<path>: <type> fields store database ids. Use imageField() for images, or a text field.`
- `sections.<slug>.fields.<path>: blockReferences are not supported. Define the blocks inline.`
- `pages: expected a non-empty array. Define at least one page.`
- `pages[<i>].slug: "<slug>" is used twice. Give each page its own slug.`
- `pages[<i>].slug: "id" is reserved for Payload's id field. Choose another slug, such as "home".`
- `pages.<slug>.sections: section id "<id>" is used twice. Give each section on a page its own id.`
- `pages.<slug>.sections.<id>.type: no section type "<type>". Use one of: <slugs>.`
- `sections.<slug>.fields.<path>: expected a field object with a string type, received <kind>. Pass Payload fields: objects with a type.` (also for `fields`, `blocks` and `tabs` that are not arrays of such objects)
- `preview.draftUrl: expected a function, received <kind>. Pass ({ slug, locale }) => string.`
- `preview.draftUrl: set without preview.url. Set preview.url too.`
- `preview.url: expected a function, received <kind>. Pass ({ slug, locale }) => string.`
- `preview.breakpoints[<i>]: width and height must be positive whole numbers. Example: { label: 'Tablet', width: 768, height: 1024 }.`
- `github.repo: "<value>" is not owner/name. Example: 'acme/site'.`
- `github.token: expected a non-empty string, received <kind or value>. Pass a token with Contents read and write on the repo.`
- `github.dir|contentDir|media.dir: "<value>" must be a relative path inside the repo. Remove leading / and any "..".`
- `media.publicPath: "<value>" must start with /. Example: '/content-media'.`
- `media.maxBytes|media.maxWidth: expected a positive whole number, received <value>. …`
- `rootDir: "<value>" is not absolute. Resolve it with path.resolve(…).`
- `schedule.secret: expected at least 16 characters, received <length>. Generate one with openssl rand -hex 32.` (or `expected a string, received <kind>`; never the secret itself)
- `access: expected a function, received <kind>. Pass ({ action, kind, page, req }) => boolean.`
- `theme: expected true, false or { defaultValue }, received <kind>. Example: theme: { defaultValue: 'dark' }.`
- `theme.defaultValue: "<value>" is not a theme. Use 'light' or 'dark'.`
- `pages.<slug>.theme: the page turns theme on, but the theme option is off. Set theme: true in the plugin options.`
- `globals: expected an array, received <kind>. Pass [{ slug, label, sections }].`
- `globals[<i>].slug: "<slug>" is used by a page or another global. Give each page and global its own slug.`
- `globals.<slug>.previewPage: no page "<slug>". Use one of: <slugs>.`
- `globalsDir: "<globalsDir>" overlaps contentDir "<contentDir>" (the same folder, or one is the other's _drafts folder). Use separate folders, such as 'content/globals'.`
- `links.pageUrl: expected a function, received <kind>. Pass ({ slug, locale }) => string.`
- `links.extra: expected a function, received <kind>. Pass ({ locale, req }) => [{ label, url }].`
  Runtime, logged and left out of the picker: `links.extra returned an entry without a label or with a URL that is not allowed (<url>).`

Runtime errors: one `errors.ts`, each with code, HTTP status and i18n key; English text:

- `stale` 409 "This page was changed since you opened it. Reload to see the latest."
- `invalid` 400 "The page has errors: <summary>." (per-field errors shown on fields)
- `not-found` 404 "No page <slug>."
- `forbidden` 403 / `unauthorized` 401. Saving over or discarding a scheduled draft without publish access is `forbidden`.
- `branch-busy` 409 "The branch kept changing while saving. Try again." (GitHub refused the ref update three times)
- `write-denied` 503 "This server isn't allowed to write <path>. Check the folder's permissions." (EACCES, EPERM; EROFS stays `read-only`)
- `read-only` 503 "This server can't write files. Edit locally, or set the github option."
- `github-auth` 502 "GitHub refused the token. Check that it can read and write <repo>."
- `github-not-found` 502 "GitHub can't find <repo> or branch <branch>." (also when a 404 on a file or folder is followed by a missing branch)
- `rate-limited` 429 (also GitHub's secondary limit: a 403 whose message says "rate limit") with Retry-After "GitHub's rate limit is reached. Try again after <time>."
- `upstream` 502 "GitHub didn't answer. Try again." (also after a 30 second timeout)
- `branch-protected` 502 "GitHub's rules for branch <branch> refused the commit. Let the token bypass them, or set github.branch to a branch without them." (a 409 or 422 on the ref update whose message names a branch rule: protection, a ruleset, required reviews, signatures or checks, push restrictions, a merge queue, a lock)
- Errors with status 500 or more are logged with `payload.logger.error`, with GitHub's answer as the cause, since editors only see the short message.
- `bad-image` 400 "Upload a JPEG, PNG, WebP, AVIF or GIF." / `too-large` 413 "Images can be at most <size>." / `too-many-pixels` 413 "Images can be at most 64 megapixels."
- `past-time` 400 "Pick a time in the future."
- `bad-secret` 401 on publish-due.
- `lfs-tracked` 503 "The repo stores <path> with Git LFS, which this plugin can't write. Remove the LFS rule for <folder> in .gitattributes." (`<folder>` is the media folder's path in the repo, with `github.dir`)
- Option errors added: `github.token: expected a string or a function, received <kind>. Pass a token with Contents read and write on the repo.`; `github.apiUrl: expected an https URL, received <value>. Pass the API base, such as https://github.example.com/api/v3.`; `hooks.afterPublish: expected a function, received <kind>. Pass ({ kind, slug, locales, sha, req }) => void.`

## 5. Payload floor

`>=3.49.0 <4`. Every API used exists at 3.49.0 (payload-researcher). The one 3.90 behaviour (value-shape rejection, beforeChange/promise.ts:175@v3.96.0) is reimplemented in the plugin. Payload internals (traverse functions, buildFormState, DocumentInfoProvider, RenderFields) live in one folder and run in the compat matrix. Peers: `payload`, `@payloadcms/ui`, `@payloadcms/next`, `@payloadcms/richtext-lexical` at the same range, `next` per matrix, `react ^19`.

## 6. Schema

Yes: one hidden collection, `git-pages-fields` (SQL table with id and timestamps; needs a migration). `HAS_DATABASE` on.

## 7. Admin UI

Yes: list view, editor view (form + live preview + breakpoints, Content/SEO tabs, Edit/Versions tabs), publish dialog (note, schedule time), draft banners, versions view with diff, image field, nav link. Look identical to the old plugin, with these changes from the walkthrough:

- Sidebar: one "Site pages" link to the list; pages are opened from the list.
- Editor header: a language switcher next to Edit/Versions (only with localization). It drives the admin locale like Payload's own locale menu, which is hidden on the plugin's list and editor views (owner, round 2: one language menu only); with `theme` on, a light/dark switch beside it. The theme is stored once per page (not per language) as top-level `theme` in the page JSON and shown live in the preview.
- Image field: "Choose from media" opens a Payload drawer with a grid of the images in `media.dir`, a close button, Escape and click-outside to close.
- Link URL: combobox as in section 2.
- Preview: blocked navigation shows a toast.
  `HAS_ADMIN_UI` on.

## 8. Outside services

GitHub REST API (`github.apiUrl`, default `api.github.com`), only with the `github` option. No other calls.

## 9. Out of scope

Remotes other than GitHub; content in the database; `upload`/`relationship`/`join` fields; cross-process write locking; automatic image cleanup; the legacy `_scheduled/` folder; translations other than English.
