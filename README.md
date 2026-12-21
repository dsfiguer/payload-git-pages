# `@dsfiguer/payload-git-pages`

Define page sections in code, let editors fill them in the Payload admin with a live preview, and publish the content to git as JSON files your site renders from.

![Page editor with the live preview](docs/screenshot.jpg)

## Install

```sh
pnpm add @dsfiguer/payload-git-pages
```

Run `payload generate:importmap` after adding the plugin to your config. The plugin adds one hidden collection, `git-pages-fields`, which never holds content; on a SQL database it needs a migration like any other collection.

## Configuration

```ts
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { gitPages, imageField, linkField } from '@dsfiguer/payload-git-pages'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig } from 'payload'

const dirname = path.dirname(fileURLToPath(import.meta.url))

export default buildConfig({
  admin: {
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [{ slug: 'posts', fields: [] }],
  db: sqliteAdapter({
    client: { url: process.env.DATABASE_URI || process.env.DATABASE_URL || 'file:./fresh.db' },
  }),
  localization: {
    defaultLocale: 'en',
    fallback: true,
    locales: ['en', 'es'],
  },
  plugins: [
    gitPages({
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      sections: [
        {
          slug: 'hero',
          fields: [
            { name: 'heading', type: 'text', localized: true, required: true },
            imageField({ name: 'image' }),
            linkField({ name: 'link' }),
          ],
          label: 'Hero',
          summaryField: 'heading',
        },
      ],
    }),
  ],
  secret: process.env.PAYLOAD_SECRET || 'fresh-install-secret',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
```

Editors open "Site pages" in the admin sidebar. Publishing the `home` page writes `content/pages/home.json`.

Image uploads also need `sharp` in `buildConfig`.

## Options

| Option                | Type                                                           | Default                                             | Description                                                                                                                                                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access`              | `({ action, kind, page, req }) => boolean \| Promise<boolean>` | every user who passes the admin collection's access | Narrows who may `read`, `edit` or `publish` each page and global. Publishing and scheduling need both `edit` and `publish`. `page` is `null` for checks not tied to one page.                                                                                                                                            |
| `admin.groupLabel`    | `string \| Record<string, string>`                             | `'Site pages'`                                      | Sidebar label, or one label per admin language.                                                                                                                                                                                                                                                                          |
| `contentDir`          | `string`                                                       | `'content/pages'`                                   | Page files, relative to the root.                                                                                                                                                                                                                                                                                        |
| `hooks.afterPublish`  | `({ kind, slug, locales, sha, req }) => void \| Promise<void>` | none                                                | Runs after each page or global is published, by an editor or a publish-due run. `kind` is `page` or `global`. `locales` holds the configured locale codes, or `null` without localization. `sha` is the commit sha, or `null` on local files. The plugin waits for it. A throw is logged and the publish still succeeds. |
| `links.extra`         | `({ locale, req }) => LinkTarget[] \| Promise<LinkTarget[]>`   | none                                                | More `{ label, url }` entries for the link field's URL picker.                                                                                                                                                                                                                                                           |
| `links.pageUrl`       | `({ locale, slug }) => string`                                 | `/` for `home`, `/<slug>` otherwise                 | Path of each page, offered in the URL picker.                                                                                                                                                                                                                                                                            |
| `disabled`            | `boolean`                                                      | `false`                                             | Turns the plugin's behaviour off. Its collection, views and import map entries stay registered.                                                                                                                                                                                                                          |
| `github.apiUrl`       | `string`                                                       | `'https://api.github.com'`                          | REST API base. For GitHub Enterprise Server, `https://<host>/api/v3`. Must be `https://`, or `http://` on localhost. A trailing `/` is dropped.                                                                                                                                                                          |
| `github.author`       | `({ user }) => { name, email } \| null`                        | the editor's name and email                         | Commit author of each change. `null` commits as the token's owner. A bad return or a throw logs a warning and commits as the token's owner.                                                                                                                                                                              |
| `github.branch`       | `string`                                                       | `'main'`                                            | Live branch. Commits go here.                                                                                                                                                                                                                                                                                            |
| `github.dir`          | `string`                                                       | repo root                                           | Site folder inside the repo, for monorepos.                                                                                                                                                                                                                                                                              |
| `github.repo`         | `string`                                                       | required with `github`                              | The repo as `owner/name`. Setting `github` saves pages and images as commits instead of local files.                                                                                                                                                                                                                     |
| `github.skipCi`       | `boolean`                                                      | `true`                                              | Starts the message of commits that change nothing on the site, such as drafts, with `[skip ci]`.                                                                                                                                                                                                                         |
| `github.token`        | `string \| (() => string \| Promise<string>)`                  | required with `github`                              | A token with Contents read and write on the repo, or a function that returns one, such as for a GitHub App installation token. The function runs once per request to the plugin and once per publish-due run. It caches and refreshes the token itself.                                                                  |
| `globals`             | `GlobalDefinition[]`                                           | none                                                | Site-wide content such as menus and footers: `{ slug, label, sections, previewPage? }`. Slugs are unique across pages and globals.                                                                                                                                                                                       |
| `globalsDir`          | `string`                                                       | `'content/globals'`                                 | Global files, relative to the root.                                                                                                                                                                                                                                                                                      |
| `media.dir`           | `string`                                                       | `'public/content-media'`                            | Uploaded images, relative to the root.                                                                                                                                                                                                                                                                                   |
| `media.maxBytes`      | `number`                                                       | `10485760`                                          | Largest accepted upload in bytes.                                                                                                                                                                                                                                                                                        |
| `media.maxWidth`      | `number`                                                       | `2400`                                              | Wider images are scaled down to this many pixels.                                                                                                                                                                                                                                                                        |
| `media.publicPath`    | `string`                                                       | `'/content-media'`                                  | URL prefix the site serves the images from.                                                                                                                                                                                                                                                                              |
| `pages`               | `PageDefinition[]`                                             | required                                            | Editable pages: `{ slug, label, sections, theme? }`. Each entry in `sections` is `{ id, type }`, where `type` is a section slug.                                                                                                                                                                                         |
| `preview.breakpoints` | `{ label, width, height }[]`                                   | Desktop 1440x900, Tablet 768x1024, Mobile 375x667   | Screen sizes offered above the live preview, besides Fit.                                                                                                                                                                                                                                                                |
| `preview.draftUrl`    | `({ locale, slug }) => string`                                 | `preview.url` with `draft=1` in its query           | Where the saved draft of a page is shown.                                                                                                                                                                                                                                                                                |
| `preview.url`         | `({ locale, slug }) => string`                                 | no preview                                          | Where the live preview loads the page. May be relative.                                                                                                                                                                                                                                                                  |
| `rootDir`             | `string`                                                       | `process.cwd()` at request time                     | Absolute base for `contentDir`, `globalsDir` and `media.dir` on local storage.                                                                                                                                                                                                                                           |
| `schedule.secret`     | `string`                                                       | scheduling off                                      | Lets editors schedule changes. Bearer token for `/api/git-pages/publish-due`, 16 or more characters.                                                                                                                                                                                                                     |
| `sections`            | `SectionDefinition[]`                                          | required                                            | Section types: `{ slug, label, fields, interfaceName?, summaryField? }`. `upload`, `relationship` and `join` fields are refused; use `imageField()`.                                                                                                                                                                     |
| `theme`               | `boolean \| { defaultValue?: 'light' \| 'dark' }`              | `false`                                             | Gives every page a light/dark setting. `true` means light by default. Set `theme: false` on a page to leave it out.                                                                                                                                                                                                      |

## Compatibility

| Payload | Database                    |
| ------- | --------------------------- |
| 3.96.0  | SQLite, MongoDB, PostgreSQL |
| 3.90.0  | SQLite                      |
| 3.83.0  | SQLite                      |
| 3.73.0  | SQLite                      |
| 3.65.0  | SQLite                      |
| 3.49.0  | SQLite                      |

## Recipes

### Render a page

Read the page's JSON file and pass it to `getPage` with the same `pages` and `sections` you give the plugin. It returns one locale, with defaults filled in. `getGlobal` does the same for a global.

```ts
import { getGlobal, getPage, seoMetadata } from '@dsfiguer/payload-git-pages/site'
```

```ts
const liveRaw = await readJson(path.join(siteRoot, contentDir, `${page.slug}.json`))
```

```ts
const localeOptions = localization && locale ? { locale, localization } : {}
```

```ts
content: getPage(page, sections, raw, { ...localeOptions, theme }),
```

Pass `content.seo` to `seoMetadata` for Next.js metadata:

```ts
return seoMetadata(content.seo)
```

### Show edits live in the preview

Set `preview.url`:

```ts
preview: {
  url: ({ locale, slug }) =>
    `/${slug === 'home' ? '' : slug}${locale ? `?locale=${locale}` : ''}`,
},
```

In a client component, pass the page through `useLivePage`. Outside the editor it returns what you gave it.

```ts
const { sections: values, theme = 'light' } = useLivePage(initial)
```

Spread `sectionAttrs(id)` on each section's root element so a click in the preview opens its fields:

```tsx
<section {...sectionAttrs(id)} style={{ padding: 24 }}>
```

If the admin and the site are on different origins, pass the admin's origin as `useLivePage(initial, { allowedOrigins })`.

### Show saved drafts

The preview's new-window button opens the page with `?draft=1`. Load the draft there and fall back to the live file. `loadDraft` returns `null` for visitors who may not read drafts. Render this route dynamically and do not cache it.

```ts
const payload = await getPayload({ config })
const requestHeaders = await headers()
const [pageDraft, headerDraft] = await Promise.all([
  loadDraft({ headers: requestHeaders, payload, slug: page.slug }),
  loadDraft({ headers: requestHeaders, payload, slug: header.slug }),
])
raw = pageDraft ?? liveRaw
rawHeader = headerDraft ?? liveHeader
```

`loadDraft` checks the editor's Payload login. The site's server must run Payload, and the browser must send the admin's login cookie with the request. That holds when the site and the admin share a host. See the troubleshooting entry if they do not.

### Revalidate the site after a publish

`hooks.afterPublish` runs once for each page or global that goes live, from the Publish button or a publish-due run. Saving a draft and scheduling do not run it. Call your site's revalidation or send a notification there:

```ts
hooks: {
  // A site would revalidate its cache here.
  afterPublish: ({ kind, req, sha, slug }) => {
    req.payload.logger.info(`Published ${kind} "${slug}"${sha ? ` in commit ${sha}` : ''}`)
  },
},
```

`locales` lists every configured locale, not only the ones that changed. `sha` is the publish commit on GitHub, or `null` on local files. The plugin waits for the hook before it answers, so a serverless host does not stop it halfway. A throw is logged with `payload.logger.error`, and the publish still succeeds.

### Save to GitHub and schedule changes

Read `token` and `secret` from environment variables.

```ts
github: { branch: 'main', dir: 'apps/site', repo: 'acme/site', token },
schedule: { secret },
```

Have a scheduler call `/api/git-pages/publish-due` with GET or POST and the header `Authorization: Bearer <secret>`. Each call publishes every draft that is due.

### Use a GitHub App installation token

Give the App Contents read and write permission on the repo. Then pass a function as `github.token`, inside `github`:

```ts
token: () => getInstallationToken(),
```

`getInstallationToken` is your own code. The plugin calls it once per request to the plugin and once per publish-due run, and sends the token it returns. The plugin keeps no copy, so the function caches the installation token and fetches a new one before it expires.

If the function throws or returns an empty value, the request fails with `GitHub refused the token`. The server log has the cause. The token itself is never logged.

### Use GitHub Enterprise Server

Set `github.apiUrl` to your server's REST API base, `https://<host>/api/v3`:

```ts
apiUrl: 'https://github.example.com/api/v3',
```

Every GitHub request goes there. The URL must use `https://`; plain `http://` is accepted only for `localhost`.

### Save content from preview deploys

A preview deploy of a feature branch runs that branch's sections. With `github.branch` left at `main`, it writes content shaped for unreleased code to the live branch. Take the branch from the deploy instead:

```ts
branch: process.env.VERCEL_GIT_COMMIT_REF || 'main',
```

Content commits from the preview then land on the feature branch and merge with the code.

Drafts and scheduled drafts on that branch merge too. Discard them before merging, or production's scheduler publishes them.

Leave `github` out of local development configs, so a local admin never writes to the live branch.

### Publish when main requires pull requests

If `main` requires pull requests, GitHub refuses the plugin's commits. Set `github.branch` to a branch without that rule, such as `content`:

```ts
branch: 'content',
```

Every commit the plugin makes then goes to `content`.

Merge `content` into `main` to put the changes live. Do it by hand, or with a workflow that opens a pull request on each push to `content` and turns on auto-merge. Editors read pages from `content`, so merge `main` back into `content` when content files change on `main`.

### Keep editors' emails out of a public repo

Commits carry the editor's name and email by default. To commit as the token's owner instead, set this inside `github`:

```ts
author: () => null,
```

Drafts, scheduled changes and uploaded images are commits too. A public repo shows them before they go live, and draft files hold the editor's name. Use a private repo for unpublished content.

### Skip builds for drafts and images

Saving a draft, scheduling and uploading an image each make a commit that changes nothing on the live site. These commits start with `[skip ci]`. GitHub Actions, Netlify and Cloudflare Pages skip them. Vercel, Render, AWS Amplify and Coolify build them anyway.

A publish commit always changes a page or global file. Tell your host to skip a build when a commit only touches these folders, and every host builds only on publish:

- `content/pages/_drafts`
- `content/globals/_drafts`
- `public/content-media`

Change the paths if you set `contentDir`, `globalsDir` or `media.dir`. With `github.dir`, they are inside that folder.

Vercel: set Settings > Git > Ignored Build Step to this command. Exit code 0 skips the build.

```sh
git diff HEAD^ HEAD --quiet -- . ':!content/pages/_drafts' ':!content/globals/_drafts' ':!public/content-media'
```

Netlify: put the command in `netlify.toml`:

```toml
[build]
ignore = "git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . ':!content/pages/_drafts' ':!content/globals/_drafts' ':!public/content-media'"
```

Cloudflare Pages and Workers Builds: add the three folders, each ending in `/*`, to the exclude list of Build watch paths. Pushes with 20 or more commits build anyway.

Render: add them to the ignored paths of Build Filters. Coolify: set Watch Paths to `**` followed by the three folders, each starting with `!` and ending in `/**`. GitHub Actions: add them to `paths-ignore` of the `push` trigger.

### Keep local drafts out of git

Without `github`, drafts are files in `content/pages/_drafts/` and `content/globals/_drafts/`. They belong to the developer who saved them. Add both folders to `.gitignore`, so a draft is not committed with your code. Change the paths if you set `contentDir` or `globalsDir`.

`.gitignore` does not affect files already in the repo. Drafts that a deployed site commits through GitHub still reach your clone.

### Format the repo with Prettier

The plugin writes JSON with every array expanded. Prettier and similar formatters rewrite it. The plugin reads a reformatted file as unchanged. Still, add `content/pages` and `content/globals` to `.prettierignore`, so `prettier --check` passes and a publish does not reformat the files back. Change the paths if you set `contentDir` or `globalsDir`; with `github.dir`, they are inside that folder.

### Rename a section id or a field

Page and global files store values under each section's `id` and each field's `name`. After a rename, the editor and `getPage` look under the new name, and the old values no longer show. The plugin has no rename option.

Publish or discard open drafts first. A draft saved before the rename counts as changed since it was opened, and a scheduled one is blocked. Then run a one-off script that moves the values to the new key in every JSON file in `content/pages` and `content/globals`, and commit it together with the code change.

### Remove a locale

Remove it from `localization.locales`. Its values are ignored and stay in the page files, so adding the locale back restores them. A localized `json` field stored only for removed locales is the exception: its value cannot be told apart from plain JSON, so it is read as the default locale's value.

## Troubleshooting

### `GitHub refused the token. Check that it can read and write <repo>.`

Give the token Contents read and write access to the repo in `github.repo`. With a token function, the same message appears when the function throws or returns an empty value; the server log has the cause.

### `GitHub's rules for branch <branch> refused the commit. Let the token bypass them, or set github.branch to a branch without them.`

The branch has protection or a ruleset, such as required pull requests, reviews, checks or signed commits. Add the token's owner or GitHub App to the bypass list. Or point `github.branch` at a branch without those rules and merge it into the live branch, as in the recipe for repos where main requires pull requests. The server log has GitHub's full answer.

### `This page was changed since you opened it. Reload to see the latest.`

Someone else saved or published the page after you opened it. Reload the editor, then make the change again.

### `This server can't write files. Edit locally, or set the github option.`

The host's disk is read-only. Set `github` so pages are saved as commits.

### `The repo stores <path> with Git LFS, which this plugin can't write. Remove the LFS rule for <folder> in .gitattributes.`

A `.gitattributes` rule with `filter=lfs` matches the uploaded image's path. The plugin commits through the GitHub API, which does not run Git LFS, so it refuses the upload instead of writing the image where LFS expects a pointer. Only uploads on GitHub are checked; on local files, your own git and its LFS hooks handle the images.

Keep the media folder out of LFS. Below the LFS rule, add a line that matches the files in `<folder>` and unsets the filter:

```gitattributes
*.webp filter=lfs diff=lfs merge=lfs -text
public/content-media/** -filter
```

Change the path if you set `media.dir` or `github.dir`. Or put that line in a `.gitattributes` inside the folder: a file in a deeper folder wins over the root one. The plugin reads `.gitattributes` in the repo root and in every folder above the image, and follows git's rules for `*`, `**`, `?`, a leading `/`, `-filter` and `!filter`. It expands `[attr]` macros from the root file. It does not support POSIX classes such as `[[:alpha:]]`; write those patterns another way.

### The saved-draft view shows the live page

The editor is signed in, the page has a saved draft, and the new-window button still shows the live page. This happens when the site runs on another host than the Payload admin. The browser sends the admin's login cookie only to the admin's host, so `loadDraft` sees no user and returns `null`.

Serve the site and the admin from one host, with Payload running in the site's server. Or set `preview.draftUrl` to a URL on the admin's host that renders the page with `loadDraft`.

### `Images can be at most 64 megapixels.`

Scale the image down before uploading it. The limit is fixed and keeps one upload from using up the server's memory.

### ``Image uploads need `sharp` in your Payload config. Pass sharp to buildConfig.``

Install `sharp` and pass it to `buildConfig({ sharp })`.
