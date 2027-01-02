# `@dsfiguer/payload-git-pages`

Define page sections in code, let editors fill them in the Payload admin with a live preview, and publish the content to git as JSON files your site renders from.

![Page editor with the live preview](docs/screenshot.jpg)

## Install

```sh
pnpm add @dsfiguer/payload-git-pages
```

## Configuration

Run these steps in a Next.js app that already runs Payload, such as a new project from Payload's blank template. The site and the admin share that app. The paths below are relative to the folder of `payload.config.ts`.

The imports end in `.js`. Remove the ending if your bundler does not map `.js` to `.ts` files.

### 1. Define a section and a page

Create `content.ts`. Keep it apart from the Payload config, because the site imports its types. `defineSection` keeps the slug in the type, so step 3 can check that the section has a component.

```ts
import {
  defineSection,
  imageField,
  linkField,
  type PageDefinition,
} from '@dsfiguer/payload-git-pages'

const hero = defineSection({
  slug: 'hero',
  fields: [
    { name: 'heading', type: 'text', required: true },
    imageField({ name: 'image' }),
    linkField({ name: 'link' }),
  ],
  label: 'Hero',
  summaryField: 'heading',
})

export const sections = [hero]

export const pages: PageDefinition[] = [
  { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] },
]
```

### 2. Add the plugin

In `payload.config.ts`, import the plugin and the content:

```ts
import { gitPages } from '@dsfiguer/payload-git-pages'

import { pages, sections } from './content.js'
```

Add this entry to `plugins`:

```ts
gitPages({
  pages,
  preview: { url: ({ slug }) => (slug === 'home' ? '/' : `/${slug}`) },
  sections,
}),
```

`preview.url` is needed for editing: the editor loads the page there and asks which sections it shows. Image uploads also need `sharp` in `buildConfig`.

Then generate the section types and the import map:

```sh
pnpm payload generate:types
pnpm payload generate:importmap
```

Each section gets an interface in `payload-types.ts`, such as `HeroSection`. Step 3 expects that file next to `payload.config.ts`. The plugin also adds one hidden collection, `git-pages-fields`, which never holds content. On a SQL database it needs a migration like any other collection.

### 3. Write a component for the section

Create `app/(frontend)/site.tsx`. It must start with `'use client'`. Import the sections with `import type`, so the browser code does not include them.

```tsx
'use client'

import type { ImageValue } from '@dsfiguer/payload-git-pages'
import { createSite, type SectionComponentProps } from '@dsfiguer/payload-git-pages/site-client'

import type { sections } from '../../content.js'
import type { HeroSection } from '../../payload-types.js'

const Hero = ({ attributes, section }: SectionComponentProps<HeroSection>) => {
  const image = section.image as ImageValue | null | undefined
  return (
    <section {...attributes}>
      <h1>{section.heading}</h1>
      {image?.src && <img alt={image.alt} src={image.src} />}
      {section.link?.url && <a href={section.link.url}>{section.link.label || section.link.url}</a>}
    </section>
  )
}

const site = createSite<typeof sections>({ components: { hero: Hero } })

export const SitePage = site.Page
```

- Each component must be a function component.
- Spread `attributes` on the root element. A click on the section in the preview then opens its fields.
- `components` needs one key per section slug. A missing or unknown key is a TypeScript error.
- Export `Page` as a constant of its own. A server component cannot read it from an exported `site` object.

### 4. Render the page

Replace `app/(frontend)/page.tsx`. The blank template already has the layout next to it.

```tsx
import { GitPage, loadPage } from '@dsfiguer/payload-git-pages/server'
import { seoMetadata } from '@dsfiguer/payload-git-pages/site'
import config from '@payload-config'
import type { Metadata } from 'next'
import { headers } from 'next/headers.js'
import { getPayload } from 'payload'

import { SitePage } from './site.js'

type Props = { searchParams: Promise<{ draft?: string | string[] }> }

// `?draft=1` shows the saved draft, but only to a logged-in admin.
const loadArgs = async ({ searchParams }: Props) => ({
  draftHeaders: (await searchParams).draft === '1' ? await headers() : undefined,
  payload: await getPayload({ config }),
  slug: 'home',
})

export async function generateMetadata(props: Props): Promise<Metadata> {
  const loaded = await loadPage(await loadArgs(props))
  return loaded ? seoMetadata(loaded.content.seo) : {}
}

export default async function HomePage(props: Props) {
  return <GitPage {...await loadArgs(props)} render={SitePage} />
}
```

`GitPage` loads the page and renders it with your components. `seoMetadata` turns the page's SEO values into Next.js metadata. It also marks the page, so the editor offers the SEO tab.

### 5. Edit the page

Start the app, open "Pages" under "Website" in the admin sidebar and choose Home. The fields appear once the page in the preview has answered. Fill in the heading and publish. The plugin writes `content/pages/home.json`, and `/` shows the new heading.

If there are no fields, see the recipe on connection states.

To add a section type, add it to `sections`, to a page's `sections` and to `components`, then generate the types again.

## Options

| Option                | Type                                                           | Default                                             | Description                                                                                                                                                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `access`              | `({ action, kind, page, req }) => boolean \| Promise<boolean>` | every user who passes the admin collection's access | Narrows who may `read`, `edit` or `publish` each page and global. Only `true` allows. Publishing and scheduling need both `edit` and `publish`. The editor is read-only, and says why, without `edit`, and on a scheduled draft without `publish`. `page` is `null` for checks not tied to one page.                     |
| `admin.group`         | `string \| Record<string, string>`                              | `'Website'`                                         | Sidebar group of the page list link, or one per admin language.                                                                                                                                                                                                                                                          |
| `admin.label`         | `string \| Record<string, string>`                              | `'Pages'`                                           | Sidebar link and title of the page list, or one per admin language.                                                                                                                                                                                                                                                      |
| `contentDir`          | `string`                                                       | `'content/pages'`                                   | Page files, relative to the root.                                                                                                                                                                                                                                                                                        |
| `hooks.afterPublish`  | `({ kind, slug, locales, sha, req }) => void \| Promise<void>` | none                                                | Runs after each page or global is published, by an editor or a publish-due run. `kind` is `page` or `global`. `locales` holds the configured locale codes, or `null` without localization. `sha` is the commit sha, or `null` on local files. The plugin waits for it. A throw is logged and the publish still succeeds. |
| `links.extra`         | `({ locale, req }) => LinkTarget[] \| Promise<LinkTarget[]>`   | none                                                | More `{ label, url }` entries for the link field's URL picker.                                                                                                                                                                                                                                                           |
| `links.pageUrl`       | `({ locale, slug }) => string`                                 | `/` for `home`, `/<slug>` otherwise                 | Path of each page, offered in the URL picker.                                                                                                                                                                                                                                                                            |
| `disabled`            | `boolean`                                                      | `false`                                             | Turns the plugin's behaviour off. Its collection, views and import map entries stay registered.                                                                                                                                                                                                                          |
| `github.apiUrl`       | `string`                                                       | `'https://api.github.com'`                          | REST API base. For GitHub Enterprise Server, `https://<host>/api/v3`. Must be `https://`, or `http://` on localhost. A trailing `/` is dropped.                                                                                                                                                                          |
| `github.author`       | `({ user }) => { name, email } \| null`                        | the editor's name and email                         | Commit author of each change. `null` commits as the token's owner. A bad return or a throw logs a warning and commits as the token's owner.                                                                                                                                                                              |
| `github.branch`       | `string`                                                       | `'main'`                                            | Live branch. Commits go here.                                                                                                                                                                                                                                                                                            |
| `github.dir`          | `string`                                                       | repo root                                           | Site folder inside the repo, for monorepos.                                                                                                                                                                                                                                                                              |
| `github.repo`         | `string`                                                       | required with `github`                              | The repo as `owner/name`. Setting `github` saves pages and images as commits instead of local files, except under `next dev`.                                                                                                                                                                                            |
| `github.skipCi`       | `boolean`                                                      | `true`                                              | Starts the message of commits that change nothing on the site, such as drafts, with `[skip ci]`.                                                                                                                                                                                                                         |
| `github.token`        | `string \| (() => string \| undefined \| Promise<string \| undefined>)` | no token: the admin is view-only                    | A token with Contents read and write on the repo, or a function that returns one, such as for a GitHub App installation token. The function runs once per request to the plugin and once per publish-due run. It caches and refreshes the token itself. Without a token the site still starts: see [Run without a GitHub token](#run-without-a-github-token). |
| `globals`             | `GlobalDefinition[]`                                           | none                                                | Site-wide content such as menus and footers: `{ slug, label, sections, previewPage?, reorder? }`. `previewPage` is the page that shows the global in the preview, by default the first page. `reorder` works as on a page. Slugs are unique across pages and globals.                                                    |
| `globalsDir`          | `string`                                                       | `'content/globals'`                                 | Global files, relative to the root.                                                                                                                                                                                                                                                                                      |
| `media.dir`           | `string`                                                       | `'public/content-media'`                            | Uploaded images, relative to the root.                                                                                                                                                                                                                                                                                   |
| `media.maxBytes`      | `number`                                                       | `10485760`                                          | Largest accepted upload in bytes.                                                                                                                                                                                                                                                                                        |
| `media.maxWidth`      | `number`                                                       | `2400`                                              | Wider images are scaled down to this many pixels.                                                                                                                                                                                                                                                                        |
| `media.publicPath`    | `string`                                                       | `'/content-media'`                                  | URL prefix the site serves the images from.                                                                                                                                                                                                                                                                              |
| `pages`               | `PageDefinition[]`                                             | required                                            | Editable pages: `{ slug, label, sections, reorder? }`. Each entry in `sections` is `{ id, type }`, where `type` is a section slug. Editors can change the order of the sections unless `reorder` is `false`.                                                                                                     |
| `preview.breakpoints` | `{ label, width, height }[]`                                   | Desktop 1440x900, Tablet 768x1024, Mobile 375x667   | Screen sizes offered above the live preview, besides Fit.                                                                                                                                                                                                                                                                |
| `preview.draftUrl`    | `({ locale, slug }) => string`                                 | `preview.url` with `draft=1` in its query           | Where the saved draft of a page is shown.                                                                                                                                                                                                                                                                                |
| `preview.url`         | `({ locale, slug }) => string`                                 | no preview                                          | Where the live preview loads the page. May be relative. Needed for editing: without it the editor offers no fields.                                                                                                                                                                                                      |
| `rootDir`             | `string`                                                       | `process.cwd()` at request time                     | The site's folder, as an absolute path. Base for `contentDir`, `globalsDir` and `media.dir` on local storage. `loadPage` and `loadGlobal` read live files there, also with `github`.                                                                                                                                     |
| `schedule.secret`     | `string`                                                       | scheduling off                                      | Lets editors schedule changes. Bearer token for `/api/git-pages/publish-due`, 16 or more characters.                                                                                                                                                                                                                     |
| `sections`            | `SectionDefinition[]`                                          | required                                            | Section types, each made with `defineSection()`: `{ slug, label, fields, interfaceName?, summaryField? }`. Upload and relationship fields work; `join` fields are refused, and so is field-level `access`, which the plugin does not apply.                                                                                                                                               |

## Compatibility

| Payload | Database                    |
| ------- | --------------------------- |
| 3.97.0  | SQLite, MongoDB, PostgreSQL |
| 3.90.0  | SQLite                      |
| 3.83.0  | SQLite                      |
| 3.73.0  | SQLite                      |
| 3.65.0  | SQLite                      |
| 3.49.0  | SQLite                      |

## Recipes

### Read the connection states

The editor offers only the sections the site shows. When it opens, the page in the preview tells it which sections have a component.

| State         | What the editor shows                                                                                                        | What to do                                                                                                                                                                              |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checking      | "Checking the connection to the site…" No fields. Save draft and Publish… are off.                                           | Wait. The page has 15 seconds to load, then 5 seconds to answer.                                                                                                                        |
| Connected     | The fields of the sections the site shows. A banner names the hidden ones.                                                   | Nothing, or add a component for each hidden section.                                                                                                                                    |
| Not connected | A notice with the cause. No fields. Publish… is off. Save draft works only for changes typed before the connection was lost. | Set `preview.url`, and render the page with `GitPage` or the global with `GitGlobal`. See the troubleshooting entry.                                                                    |
| Unreachable   | All fields, with a warning that the site did not load. Saving and publishing work.                                           | Start the site, or fix the URL that `preview.url` returns. An error status other than 404 or 410 counts as unreachable, and so does a redirect to another origin, such as a login page. |

"Check again" reloads the preview and repeats the check. Versions, Discard draft and Unschedule work in every state.

A global is checked on its `previewPage`, by default the first page. Render the global there.

The check has limits:

- It does not notice a component that ignores one of its fields.
- It runs in the editor only. The save endpoints do not repeat it.
- A hidden section keeps its stored content and is still validated on publish.

The SEO tab follows the same check. A connected page offers it only when the site uses the SEO values: `seoMetadata()` marks the page by itself. If you build the metadata from `content.seo` by hand, pass `seo: true` to `createSite`, or to `useConnectedSections` next to `sectionIds`. Hidden SEO values stay in the file. An unreachable site shows the tab, as it shows all fields.

### Reorder sections

Editors can move a section with the handle on its left, or with Move Up and Move Down in its menu. The up and down arrow keys move the section while its handle has focus. The preview follows at once, and the new order goes live when the page is published. It is the same in every language.

The order of `sections` in your code is the default. The page's file gets an `order` list only when an editor chose another one. A section you add in code later appears after the section it follows in code. To keep the order of a page or global fixed, set `reorder: false` on it. An order that was saved before stays in the file and is ignored.

The handles appear when the site follows the order. `createSite` does. If you render the page yourself, see that recipe.

### Add a menu or footer

A global holds content that several pages share. Define its section and the global in `content.ts`. Import the `GlobalDefinition` type next to `PageDefinition`:

```ts
const menu = defineSection({
  slug: 'menu',
  fields: [
    {
      name: 'items',
      type: 'array',
      fields: [linkField({ name: 'link', localized: true, required: true })],
    },
  ],
  label: 'Menu',
})

export const header: GlobalDefinition = {
  slug: 'header',
  label: 'Header menu',
  previewPage: 'home',
  sections: [{ id: 'menu', type: 'menu' }],
}

export const globals: GlobalDefinition[] = [header]
```

Add `menu` to `sections`, and pass `globals` to the plugin. After generating the types, import `MenuSection` in `site.tsx` and write the component:

```tsx
type Link = { label?: null | string; url?: null | string }

const LinkAnchor = ({ link }: { link: Link | null | undefined }) =>
  link?.url ? <a href={link.url}>{link.label || link.url}</a> : null

const Menu = ({ attributes, section }: SectionComponentProps<MenuSection>) => (
  <nav {...attributes} style={{ display: 'flex', gap: 16, padding: 16 }}>
    {section.items?.map((row, index) => (
      <LinkAnchor key={row.id ?? index} link={row.link} />
    ))}
  </nav>
)
```

Add `menu: Menu` to `components`, and export the renderer for globals:

```tsx
export const SiteGlobal = site.Global
```

Render the global as a child of `GitPage`. Children go above the sections. `args` holds `payload` and `draftHeaders`, as returned by `loadArgs` in step 4.

```tsx
<GitPage {...args} render={SitePage} slug={slug}>
  <GitGlobal {...args} render={SiteGlobal} slug={header.slug} />
</GitPage>
```

For a footer, put `GitGlobal` after `GitPage` instead.

### Use collections in a section

A section can hold `relationship` and `upload` fields, so it can show documents of any Payload collection. This example shows a form of the official `@payloadcms/plugin-form-builder` and a photo from a `media` upload collection.

Install the form builder in the same version as `payload`:

```sh
pnpm add @payloadcms/plugin-form-builder
```

Import `formBuilderPlugin` from it in `payload.config.ts`, and add it to `plugins`. This one leaves out the form field types that the site does not render:

```ts
formBuilderPlugin({ fields: { country: false, message: false, number: false, state: false } }),
```

Define the section in `content.ts`:

```ts
const contact = defineSection({
  slug: 'contact',
  fields: [
    { name: 'heading', type: 'text', localized: true },
    { name: 'form', type: 'relationship', relationTo: 'forms' },
    { name: 'photo', type: 'upload', relationTo: 'media' },
  ],
  label: 'Contact',
  summaryField: 'heading',
})
```

Add `contact` to `sections` and to a page's `sections`, generate the types and the import map again, and write the component. Import `ContactSection` from `payload-types.ts`:

```tsx
// `form` and `photo` are the documents, or null when one was deleted or is not public.
const Contact = ({
  attributes,
  section: { form, heading, photo },
}: SectionComponentProps<ContactSection>) => (
  <section {...attributes} style={{ padding: 24 }}>
    <h2>{heading}</h2>
    {typeof photo === 'object' && photo?.url && (
      <img alt={photo.alt ?? ''} src={photo.url} style={{ height: 'auto', maxWidth: '100%' }} />
    )}
    {typeof form === 'object' && form && <ContactForm form={form} key={form.id} />}
  </section>
)
```

Add `contact: Contact` to `components`. `ContactForm` is your own component: the form builder stores the form's fields, and your site renders them. On submit it posts the answers to the form builder's `form-submissions` collection. Here `fields` is `form.fields`, and `submittedValue` reads one answer from the submitted `FormData`:

```ts
const response = await fetch('/api/form-submissions', {
  body: JSON.stringify({
    form: form.id,
    submissionData: fields.map((field) => ({
      field: field.name,
      value: submittedValue(field, data),
    })),
  }),
  headers: { 'Content-Type': 'application/json' },
  method: 'POST',
})
```

The file stores ids, not documents. The site reads the documents from the database when it renders:

- `loadPage`, `loadGlobal`, `GitPage` and `GitGlobal` return the documents. `getPage`, `getGlobal` and `loadDraft` return the ids as stored.
- Payload collections are private by default. Set `access.read` on the collection, or visitors get nothing. The site reads documents as a visitor who is not signed in, or as the signed-in user when you pass `draftHeaders`. The form builder's `forms` collection is public already. For `media`, set:

  ```ts
  access: { read: () => true },
  ```

- The editor warns above the fields when visitors cannot see a chosen document.
- A document that is deleted or not readable becomes `null`, and a `hasMany` list leaves it out. The component must handle that. The server log has one warning per document.
- Ids belong to one database. Content published against one database can point at another document, or none, in another. Publish from an admin that uses the site's production database.
- A static page keeps the old document until you revalidate it. `hooks.afterPublish` does not run when a document changes, so revalidate in an `afterChange` hook of the collection.
- Documents are populated to Payload's `defaultDepth`. A field with `maxDepth: 0` keeps its ids. Any other `maxDepth` is ignored.

For images, choose by where the file should live. `imageField()` keeps the image as a file in git, next to the content, and needs no database. An `upload` field points at a document in a collection such as Media. Use it for images that Payload already manages or that other collections share.

### Serve several pages from one route

Define another page and add it to `pages`:

```ts
const aboutUs: PageDefinition = {
  slug: 'about-us',
  label: 'About us',
  sections: [
    { id: 'intro', type: 'hero' },
    { id: 'note', type: 'callout' },
  ],
}
```

`callout` is a second section type. It needs an entry in `sections` and a component, like `hero`. Move `page.tsx` to `app/(frontend)/[[...slug]]/page.tsx`, so one route answers every path, and import `../site.js` there. Read the slug from the route's `params`:

```ts
(await params).slug?.join('/') ?? 'home',
```

`GitPage` throws for an unknown slug. In a dynamic route, call `loadPage` first. It returns `null` for an unknown slug, so the route can answer with a 404. Here `page` is its result, and `notFound` comes from `next/navigation`:

```ts
if (!page) {
  notFound()
}
```

### Translate the content

Set `localization` in the Payload config, and mark each field that differs per language:

```ts
{ name: 'heading', type: 'text', localized: true },
```

Put the language in `preview.url`, so the preview shows the one being edited:

```ts
preview: {
  url: ({ locale, slug }) =>
    `/${slug === 'home' ? '' : slug}${locale ? `?locale=${locale}` : ''}`,
},
```

In the route, read the language from the URL. Here `requestedLocale` is the `locale` query parameter:

```ts
const { localization } = payload.config
const locale = localization ? (requestedLocale ?? localization.defaultLocale) : undefined
if (localization && locale && !localization.localeCodes.includes(locale)) {
  notFound()
}
```

Pass `locale` to `loadPage`, `GitPage` and `GitGlobal`. Without it they use the default language. They throw for an unknown one, so the route checks it first.

You can move `localized` between a list or group and the fields inside it later. Saved translations move along when a page is read:

- From the fields to the list: each language gets its own copy of the rows.
- From the list to its fields: rows of two languages belong together when they have the same `id`, or the same place in lists of the same length and block types. Other rows show the default language, and the next save drops their translations.

### Change or translate the admin text

The plugin's admin text is English only, whatever language the admin uses. To change or translate it, set strings under `git-pages` in `i18n.translations` of the Payload config. A string you leave out stays in the plugin's English. The `GitPagesTranslations` type from `@dsfiguer/payload-git-pages` lists every key:

```ts
const spanish: Partial<GitPagesTranslations> = {
  errorNotFound: 'No existe la página {{slug}}.',
  saveDraft: 'Guardar borrador',
}
```

Keep placeholders such as `{{slug}}`. Pass the strings for each language to `buildConfig`, with `en` and `es` imported from `payload/i18n/en` and `payload/i18n/es`:

```ts
i18n: {
  supportedLanguages: { en, es },
  translations: {
    en: { 'git-pages': { saveDraft: 'Save for later' } },
    es: { 'git-pages': spanish },
  },
},
```

### See what a draft changes

The editor tints each field that differs from the published page, including edits that are not saved yet, and marks its section "Changed". In a list, an added item is tinted, and the list itself when an item was removed. A section or list item that was moved is marked "Moved" with the place it had. It compares the language you are editing. A page that was never published has nothing to compare with.

### Show saved drafts

The preview's new-window button opens the page with `?draft=1`. Pass the request's headers as `draftHeaders` when that parameter is set, as the page in step 4 does:

```ts
draftHeaders: (await searchParams).draft === '1' ? await headers() : undefined,
```

`loadPage`, `loadGlobal`, `GitPage` and `GitGlobal` all take `draftHeaders`. They show the saved draft to an editor who may read it, and the live file to everyone else. `draftShown` in the result of `loadPage` and `loadGlobal` says which one it is. Render this route dynamically and do not cache it.

The draft check uses the editor's Payload login, so the browser must send the admin's login cookie with the request. That holds when the site and the admin share a host. See the troubleshooting entry if they do not.

### Use a site on another origin

The page in the preview answers only an admin on its own origin. If the admin is on another one, pass the admin's origin in the `allowedOrigins` array of `createSite`. Return an absolute URL from `preview.url`.

`GitPage`, `GitGlobal` and the loaders read the plugin's options from the Payload config, so the site's server must run Payload with the same config.

### Render it yourself

Use this instead of `createSite` and `GitPage` when the site has its own renderer. `getPage` takes a page definition, the sections and the page's parsed JSON file, and returns one locale with defaults filled in. `getGlobal` does the same for a global.

```ts
import { getPage } from '@dsfiguer/payload-git-pages/site'
```

Pass `{ locale, localization }` as the fourth argument, with `localization` from the Payload config. Relationship and upload values stay ids here, while the live preview sends documents. Use `loadPage` or `loadGlobal` to get documents in both.

Render the result in a client component:

```tsx
'use client'

import type { PageContent } from '@dsfiguer/payload-git-pages'
import { sectionAttrs } from '@dsfiguer/payload-git-pages/site'
import { useConnectedSections, useLivePage } from '@dsfiguer/payload-git-pages/site-client'

// Outside the component, so it lists every section, also one that is empty now.
const sectionIds = ['hero']

export const Home = ({ initial }: { initial: PageContent }) => {
  const { sections } = useLivePage(initial, { slug: 'home' })
  useConnectedSections({ kind: 'page', sectionIds, slug: 'home' })
  const heading = sections.hero?.heading
  return (
    <section {...sectionAttrs('hero')}>
      <h1>{typeof heading === 'string' ? heading : ''}</h1>
    </section>
  )
}
```

The component does three things:

1. It passes the content through `useLivePage(initial, { slug })`, or `useLiveGlobal(slug, initial)` for a global. Outside the editor they return what you gave them.
2. It calls `useConnectedSections({ kind, slug, sectionIds })` with the ids of the sections the component renders. `kind` is `'page'` or `'global'`. Without this call the editor stays "Not connected" and offers no fields. Add `seo: true` if you build the page's metadata from `content.seo` without `seoMetadata()`. Add `reorder: true` if you render the sections in the order of `content.order`, which lists every section id; editors can then move them.
3. It spreads `sectionAttrs(id)` on each section's root element, or `sectionAttrs(id, { global: slug })` in a global.

List a section in `sectionIds` also when it is empty, or an editor cannot fill it in. The three hooks take `{ allowedOrigins }` as their last argument. They come from `@dsfiguer/payload-git-pages/site-client`, and `sectionAttrs` from `@dsfiguer/payload-git-pages/site`.

For saved drafts, `loadDraft({ headers, payload, slug })` from `@dsfiguer/payload-git-pages/server` returns the draft's raw JSON for `getPage` or `getGlobal`. It returns `null` when there is no draft or the visitor may not read it; use the live file then.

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

### See and restore earlier versions

A version is a git commit that changed the page's file. The Versions tab lists the newest 50. "Restore this version" loads one into the editor, and nothing changes until you save.

| Storage       | When a version appears                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Local files   | When you commit the page's file, such as `content/pages/home.json`. Several publishes before one commit make one version. |
| With `github` | On each publish that changes the page. The server needs no git and no copy of the repo.                                   |

On local files the plugin never commits. The site must be in a git repo, and the server must be able to run `git`. Until you commit a published change, the editor shows "Not committed" and the Versions tab asks you to commit the file.

Under `next dev`, versions work as on local files, also with `github` set.

The publish dialog asks what you changed only when it commits to GitHub. The answer becomes the commit message, which the Versions tab shows as the description. On local files, your own commit message is the description.

### Save to GitHub and schedule changes

Read `token` and `secret` from environment variables.

```ts
github: { branch: 'main', dir: 'apps/site', repo: 'acme/site', token },
schedule: { secret },
```

Have a scheduler call `/api/git-pages/publish-due` with GET or POST and the header `Authorization: Bearer <secret>`. Each call publishes every draft that is due, checking each as the user who last scheduled or saved it, so a `validate` function sees them as `req.user`. If that user no longer exists, or may no longer publish the page (the admin collection's access, or `access` for `edit` and `publish`), the page needs review, and a save by someone who may publish it brings it back, unless the live page has changed as well: then schedule or publish it again. publish-due has no editor request, so an `access` function gets a `req` with that user and no headers or cookies. When an `access` or `validate` function throws, that page is listed under `skipped` in the answer and the error is in the server log. The other pages go live, and the next call tries the skipped one again. On local files, a page that cannot be written is listed and logged the same way.

To schedule a change, an editor chooses "Publish…", then "Later" and a time.

Under `next dev` the plugin saves local files even with `github` set, so `token` may be empty and nothing is written to the live branch. `schedule.secret` is still required. Commit and push the published files and uploaded images yourself. New drafts stay on your machine, as in [How drafts stay out of git](#how-drafts-stay-out-of-git). To try commits to GitHub on your machine, run a production build with `next build` and `next start`.

### Run without a GitHub token

With `github` set and no token, or with a token GitHub refuses, the site starts and the admin is view-only. It shows the content files on the server, which can be older than the ones on GitHub.

| Still works                                   | Off until GitHub is connected            |
| --------------------------------------------- | ---------------------------------------- |
| The page list and each page's fields          | Save draft, Discard draft                |
| Live preview and the saved-draft view         | Publish, Schedule, Unschedule            |
| Images already in the media folder            | Image uploads                            |
| Versions, if the server has the repo's `.git` | Restoring a version, and publish-due     |

A notice above the list and the editor says what is missing. After you set the token, restart the server if it reads the token from an environment variable, then choose "Check again".

Nothing is saved to the server instead, because the next deploy would drop it. To edit without a token, run `next dev`, which saves local files.

### Use a GitHub App installation token

Give the App Contents read and write permission on the repo. Then pass a function as `github.token`, inside `github`:

```ts
token: () => getInstallationToken(),
```

`getInstallationToken` is your own code. The plugin calls it once per request to the plugin and once per publish-due run, and sends the token it returns. The plugin keeps no copy, so the function caches the installation token and fetches a new one before it expires.

If the function throws, the admin is view-only and says `GitHub refused the token`. If it returns an empty value, there is no token, and the admin is view-only too. The server log has the cause. The token itself is never logged.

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

Drafts, scheduled changes and uploaded images are commits too. A public repo shows them before they go live. A draft file holds the editor's name. Unless `author` returns `null`, it also holds the commit author's name and email, which are the editor's by default. A scheduled draft also holds the user's id and collection. Use a private repo for unpublished content.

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

### How drafts stay out of git

On local files, which `next dev` always uses, drafts are files in `content/pages/_drafts/` and `content/globals/_drafts/`. They stay on the machine of the developer who saved them. Saving a draft adds a `.gitignore` to its folder that ignores the whole folder, itself included. You have nothing to set up. A `.gitignore` that is already there is left alone.

`.gitignore` does not affect files already in the repo:

- If you committed a draft by mistake, run `git rm --cached` on it once.
- Drafts that a deployed site commits through GitHub still reach your clone, and git shows your changes to them. Do not commit those changes: production's scheduler publishes a scheduled draft that you push, and removing the file deletes the editor's draft.
- If you have a local draft of the same page, `git pull` replaces it with the deployed site's draft without asking.

### Format the repo with Prettier

The plugin writes JSON with every array expanded. Prettier and similar formatters rewrite it. The plugin reads a reformatted file as unchanged. Still, add `content/pages` and `content/globals` to `.prettierignore`, so `prettier --check` passes and a publish does not reformat the files back. Change the paths if you set `contentDir` or `globalsDir`; with `github.dir`, they are inside that folder.

### Rename a section id or a field

Page and global files store values under each section's `id` and each field's `name`. After a rename, the editor and the site look under the new name, and the old values no longer show. A renamed section also loses its place in the file's `order` list, if there is one. The plugin has no rename option.

Publish or discard open drafts first. A draft saved before the rename counts as changed since it was opened, and a scheduled one is blocked. Then run a one-off script that moves the values to the new key, and renames the id in `order`, in every JSON file in `content/pages` and `content/globals`, and commit it together with the code change.

### Remove a locale

Remove it from `localization.locales`. Its values are ignored and stay in the page files, so adding the locale back restores them. A localized `json` field stored only for removed locales is the exception: its value cannot be told apart from plain JSON, so it is read as the default locale's value.

### Turn localization off

Remove `localization` from the Payload config. Pages stored in several languages are then read in one, by the site and the editor. The files do not say which language was the default, so the plugin takes the one with the most values in each page or global, and the first by code when several have as many. A value missing in that language, or a list empty in it, is read in the next one.

- The files keep all languages until a page is next saved and published. That publish writes one language and drops the others.
- The language is chosen again for each page, saved draft and old version. Before you publish a draft or restore a version, check its language if your translations are incomplete. To choose the language yourself, run a one-off script that replaces each object of languages in the files with the value you want.
- Keep `localized: true` on the fields until every page is published again. A field without it is read in one language only if other fields of the page show which languages were used.
- A localized `json` field is always read that way, because its value can look like a list of languages. A localized group is too, unless its languages have two-letter codes such as `en` or `pt-BR`.

With `getPage` or `getGlobal`, pass `{ localization: false }`, and `locale` to choose the language. Without `localization` they return values as stored.

## Troubleshooting

### `Not connected to the site. The page in the preview did not say which sections it shows.`

The page loaded, but it did not report its sections. Check these causes, then choose "Check again":

- The page does not use `GitPage`, or the global is not rendered with `GitGlobal` on its preview page. A site with its own renderer must call `useConnectedSections`.
- `preview.url` returns the address of another page, or one that does not exist. Open the URL in a browser tab and check that it shows the page you are editing.
- The admin is on another origin that `allowedOrigins` does not list. Add its origin, such as `https://admin.example.com`. Include `https://` or `http://`; a path or trailing slash is ignored.
- The admin is served with `Referrer-Policy: no-referrer`. The page uses the referrer to learn which admin framed it. Use `strict-origin-when-cross-origin`. On two origins, `same-origin` hides the referrer too.
- The browser refuses to frame the site. Look for the refusal in the browser console. Remove `X-Frame-Options: DENY` from the site's responses, or `SAMEORIGIN` when the admin is on another origin. With a Content Security Policy, allow the admin in the site's `frame-ancestors` and the site in the admin's `frame-src`.

### `Not connected to the site, as there is no preview URL. Set preview.url in the plugin options.`

Set `preview.url`, as in step 2 of the configuration. The editor offers no fields without it.

### `The site does not show these sections, so they are hidden: <sections>. Their saved content is kept.`

The page answered, but it has no component for these sections. Add one for each section's slug to `components` in `createSite`, or the section's id to `sectionIds` if you call `useConnectedSections`. If the page should not have the section, remove it from the page's `sections`.

### `These errors are in sections the site does not show: <sections>.`

A hidden section is still validated on publish, so an empty required field in it stops the publish. Add the section's component to edit the field, or remove the section from the page's `sections`. If the message names SEO, see the entry on the missing SEO tab.

### `Visitors cannot see these documents, so the site leaves them out: <documents>. Publish them or check the read access of their collection.`

You can read these documents, but a visitor who is not signed in cannot. Set `access.read` on their collection so that it allows visitors. If the collection has drafts and shows visitors only published documents, publish the document.

### `A section points at document "<id>" of "<collection>", which is deleted or not readable by the visitor, so the site leaves it out.`

This warning is in the server log. Pick another document in the editor, or check the collection's `access.read`. If the content was published against another database, the id may not exist in this one.

### The editor has no SEO tab

The page in the preview did not say that it uses the SEO values. Check these causes, then choose "Check again":

- The page's `generateMetadata` does not return `seoMetadata(content.seo)`. Add it, as in step 4 of the configuration.
- The metadata overrides `other`. `seoMetadata()` marks the page with a `git-pages:seo` entry there. If you spread its result and set your own `other`, spread the `other` it returns into yours.
- You build the metadata by hand. Pass `seo: true` to `createSite` or `useConnectedSections`.

Globals have no SEO tab. SEO values that were saved before stay in the file.

### Sections have no handle to move them

- The page or global has `reorder: false`, or shows only one section.
- The site renders the page itself and did not say that it follows the order. Render the sections in the order of `content.order` and pass `reorder: true` to `useConnectedSections`. If several components report the same page, each must pass it.
- You may not edit this page, or it has a scheduled draft and you may not publish it. The plugin's `access` option decides that.

### The site shows default content after a deploy

`loadPage` found no content file and used the field defaults. The server log says that the folder does not exist:

```text
[@dsfiguer/payload-git-pages] <folder> does not exist, so the site shows default content. If content was published, include the folder in the deploy (outputFileTracingIncludes in Next.js).
```

`loadPage` and `loadGlobal` read the files from the site's disk, also with `github` set. A serverless host may deploy only the files that Next.js traced, and these are read by a path it may not trace. Add the files in `contentDir` and `globalsDir` to `outputFileTracingIncludes` in the Next.js config, for each route that renders them. This fix was not tested on a host.

If the folder is in the deploy but in another place, set `rootDir` to the folder that contains `content`. Before the first publish, default content is expected.

### `GitHub is not connected, so you can view the content but not change it.`

`github` is set and `github.token` is empty. Set a token with Contents read and write access to the repo in `github.repo`, as in [Run without a GitHub token](#run-without-a-github-token). Requests that save, such as publish-due, answer `GitHub is not connected, so nothing can be saved.` `next start` uses GitHub on your machine too. To edit without a token, run `next dev`.

### `GitHub refused the token, so you can view the content but not change it.`

The token is wrong, has expired, or lacks access. Give it Contents read and write access to the repo in `github.repo`. With a token function, the same message appears when the function throws; the server log has the cause. Requests that save answer `GitHub refused the token. Check that it can read and write <repo>.`

### `GitHub's rules for branch <branch> refused the commit. Let the token bypass them, or set github.branch to a branch without them.`

The branch has protection or a ruleset, such as required pull requests, reviews, checks or signed commits. Add the token's owner or GitHub App to the bypass list. Or point `github.branch` at a branch without those rules and merge it into the live branch, as in the recipe for repos where main requires pull requests. The server log has GitHub's full answer.

### `This page was changed since you opened it. Reload to see the latest.`

Someone else saved or published the page after you opened it. Reload the editor, then make the change again.

### `This server can't write files. Edit locally, or set the github option.`

The host's disk is read-only. Set `github` so pages are saved as commits.

### `This server can't use Git, so it can't list versions. Install Git, and check that the server's user owns the repo.`

On local files the plugin reads versions with the `git` command. Either the server has no `git`, or git refuses the repo because another user owns it. In a container, install `git` and make the user that runs the site the owner of the repo folder. Pages load and publish without it.

### `The repo stores <path> with Git LFS, which this plugin can't write. Remove the LFS rule for <folder> in .gitattributes.`

A `.gitattributes` rule with `filter=lfs` matches the uploaded image's path. The plugin commits through the GitHub API, which does not run Git LFS, so it refuses the upload instead of writing the image where LFS expects a pointer. Only uploads on GitHub are checked; on local files, your own git and its LFS hooks handle the images.

Keep the media folder out of LFS. Below the LFS rule, add a line that matches the files in `<folder>` and unsets the filter:

```gitattributes
*.webp filter=lfs diff=lfs merge=lfs -text
public/content-media/** -filter
```

Change the path if you set `media.dir` or `github.dir`. Or put that line in a `.gitattributes` inside the folder: a file in a deeper folder wins over the root one. The plugin reads `.gitattributes` in the repo root and in every folder above the image, and follows git's rules for `*`, `**`, `?`, a leading `/`, `-filter` and `!filter`. It expands `[attr]` macros from the root file. It does not support POSIX classes such as `[[:alpha:]]`; write those patterns another way.

### The saved-draft view shows the live page

The editor is signed in, the page has a saved draft, and the new-window button still shows the live page. This happens when the site runs on another host than the Payload admin. The browser sends the admin's login cookie only to the admin's host, so the site sees no user and shows the live file.

Serve the site and the admin from one host, with Payload running in the site's server. Or set `preview.draftUrl` to a URL on the admin's host that renders the page with `draftHeaders`.

### `Images can be at most 64 megapixels.`

Scale the image down before uploading it. The limit is fixed and keeps one upload from using up the server's memory.

### ``Image uploads need `sharp` in your Payload config. Pass sharp to buildConfig.``

Install `sharp` and pass it to `buildConfig({ sharp })`.
