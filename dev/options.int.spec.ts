import { gitPages, type GitPagesOptions, imageField } from '@dsfiguer/payload-git-pages'
import { buildConfig } from 'payload'
import { expect, onTestFinished, test, vi } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'

const validOptions: GitPagesOptions = {
  pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
  sections: [{ slug: 'hero', fields: [{ name: 'heading', type: 'text' }], label: 'Hero' }],
}

const validOptionList =
  'Valid options: access, admin, contentDir, disabled, github, globals, globalsDir, hooks, links, media, pages, preview, rootDir, schedule, sections.'

const build = (overrides: Record<string, unknown> = {}) =>
  buildConfig({
    db: databaseAdapter(),
    plugins: [gitPages({ ...validOptions, ...overrides })],
    secret: 'test-secret',
  })

const hero = (field: unknown) => ({
  sections: [{ slug: 'hero', fields: [field], label: 'Hero' }],
})

test.each([
  [
    'an unknown option, suggesting the close one',
    { page: [] },
    `[@dsfiguer/payload-git-pages] page: unknown option. Did you mean "pages"? ${validOptionList}`,
  ],
  [
    'an option of the previous API, naming the new one',
    { git: {} },
    `[@dsfiguer/payload-git-pages] git: unknown option. Did you mean "github"? ${validOptionList}`,
  ],
  [
    'a section type that does not exist',
    { pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'heroo' }] }] },
    '[@dsfiguer/payload-git-pages] pages.home.sections.hero.type: no section type "heroo". Use one of: hero.',
  ],
  [
    'a section id that reads as a number',
    { pages: [{ slug: 'home', label: 'Home', sections: [{ id: '2024', type: 'hero' }] }] },
    '[@dsfiguer/payload-git-pages] pages.home.sections[0].id: "2024" reads as a number, which Payload\'s forms take for a row of a list. Add a word, such as "section-2024".',
  ],
  [
    'two section types with the same interface name',
    {
      sections: [
        { slug: 'hero-1', fields: [{ name: 'heading', type: 'text' }], label: 'Hero 1' },
        { slug: 'hero1', fields: [{ name: 'heading', type: 'text' }], label: 'Hero one' },
      ],
    },
    '[@dsfiguer/payload-git-pages] sections.hero1.interfaceName: "Hero1Section" is also the interface name of section type "hero-1". Set a different interfaceName on one of them.',
  ],
  [
    'join fields',
    hero({ name: 'posts', type: 'join', collection: 'posts', on: 'hero' }),
    '[@dsfiguer/payload-git-pages] sections.hero.fields.posts: join fields need a saved document. Use a relationship field.',
  ],
  [
    'a section field with its own access',
    hero({
      name: 'meta',
      type: 'group',
      fields: [{ name: 'price', type: 'text', access: { update: () => false } }],
    }),
    '[@dsfiguer/payload-git-pages] sections.hero.fields.meta.price: field access is not applied to section content. Remove access, and limit who edits or publishes with the access option of the plugin.',
  ],
  [
    'a content folder outside the site',
    { contentDir: '../elsewhere' },
    '[@dsfiguer/payload-git-pages] contentDir: "../elsewhere" must be a relative path inside the repo. Remove leading / and any "..".',
  ],
  [
    'a page folder inside a drafts folder',
    { contentDir: 'content/_drafts' },
    '[@dsfiguer/payload-git-pages] contentDir: "content/_drafts" is in a _drafts folder, which holds drafts only. Use a folder with another name.',
  ],
  [
    'a globals folder inside a drafts folder',
    { globalsDir: 'content/pages/_drafts/globals' },
    '[@dsfiguer/payload-git-pages] globalsDir: "content/pages/_drafts/globals" is in a _drafts folder, which holds drafts only. Use a folder with another name.',
  ],
  [
    'an image folder inside a drafts folder',
    { media: { dir: 'public/_drafts' } },
    '[@dsfiguer/payload-git-pages] media.dir: "public/_drafts" is in a _drafts folder, which holds drafts only. Use a folder with another name.',
  ],
  [
    'a short schedule secret',
    { schedule: { secret: 'short' } },
    '[@dsfiguer/payload-git-pages] schedule.secret: expected at least 16 characters, received 5. Generate one with openssl rand -hex 32.',
  ],
  [
    'a schedule secret that is not set',
    { schedule: { secret: undefined } },
    '[@dsfiguer/payload-git-pages] schedule.secret: expected a string, received undefined. Generate one with openssl rand -hex 32.',
  ],
  [
    'a GitHub token that is not set',
    { github: { repo: 'acme/site', token: undefined } },
    '[@dsfiguer/payload-git-pages] github.token: expected a string or a function, received undefined. Pass a token with Contents read and write on the repo.',
  ],
  [
    'a GitHub token with a line break, without printing it',
    { github: { repo: 'acme/site', token: 'ghp_secretvalue\nX-Evil: 1' } },
    '[@dsfiguer/payload-git-pages] github.token: the token has spaces, line breaks or other characters a token never has. Pass a token with Contents read and write on the repo.',
  ],
  [
    'a GitHub token with a space around it, without printing it',
    { github: { repo: 'acme/site', token: ' ghp_secretvalue ' } },
    '[@dsfiguer/payload-git-pages] github.token: the token has spaces, line breaks or other characters a token never has. Pass a token with Contents read and write on the repo.',
  ],
  [
    'a GitHub token with a NUL, without printing it',
    { github: { repo: 'acme/site', token: 'ghp_secret\0value' } },
    '[@dsfiguer/payload-git-pages] github.token: the token has spaces, line breaks or other characters a token never has. Pass a token with Contents read and write on the repo.',
  ],
  [
    'a GitHub apiUrl that is plain http',
    { github: { apiUrl: 'http://ghe.example.com/api/v3', repo: 'acme/site', token: 'token' } },
    '[@dsfiguer/payload-git-pages] github.apiUrl: expected an https URL, received "http://ghe.example.com/api/v3". Pass the API base, such as https://github.example.com/api/v3.',
  ],
  [
    'a GitHub apiUrl that is not a URL',
    { github: { apiUrl: 'ghe.example.com', repo: 'acme/site', token: 'token' } },
    '[@dsfiguer/payload-git-pages] github.apiUrl: expected an https URL, received a string that is not a URL. Pass the API base, such as https://github.example.com/api/v3.',
  ],
  [
    'a GitHub apiUrl with credentials, without printing them',
    {
      github: {
        apiUrl: 'ftp://admin:hunter2@ghe.example.com/api/v3/',
        repo: 'acme/site',
        token: 'token',
      },
    },
    '[@dsfiguer/payload-git-pages] github.apiUrl: expected an https URL, received "ftp://ghe.example.com/api/v3". Pass the API base, such as https://github.example.com/api/v3.',
  ],
  [
    'an https GitHub apiUrl with credentials, without printing them',
    {
      github: {
        apiUrl: 'https://admin:hunter2@ghe.example.com/api/v3',
        repo: 'acme/site',
        token: 'token',
      },
    },
    '[@dsfiguer/payload-git-pages] github.apiUrl: expected an https URL, received "https://ghe.example.com/api/v3". Pass the API base, such as https://github.example.com/api/v3.',
  ],
  [
    'an access option that is not a function',
    { access: true },
    '[@dsfiguer/payload-git-pages] access: expected a function, received boolean. Pass ({ action, kind, page, req }) => boolean.',
  ],
  [
    'a github.author that is not a function',
    { github: { author: 'bot', repo: 'acme/site', token: 'token' } },
    '[@dsfiguer/payload-git-pages] github.author: expected a function, received string. Pass ({ user }) => ({ name, email }), or () => null to commit as the token owner.',
  ],
  [
    'a malformed GitHub repo',
    { github: { repo: 'site', token: 'token' } },
    '[@dsfiguer/payload-git-pages] github.repo: "site" is not owner/name. Example: \'acme/site\'.',
  ],
])('rejects %s', async (_, overrides, message) => {
  const error: unknown = await (async () => build(overrides))().catch((caught: unknown) => caught)

  expect(error).toMatchObject({ message })
  expect(error instanceof Error ? error.message : '').not.toMatch(/ghp_secret|hunter2/)
})

const reorderRefusal = (where: string) =>
  `[@dsfiguer/payload-git-pages] ${where}.reorder: expected a boolean, received string. Pass false to keep the order of sections, or leave it out.`

test('a reorder value that is not a boolean is refused', async () => {
  const page = { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }
  await expect(build({ pages: [{ ...page, reorder: 'false' }] })).rejects.toThrow(
    reorderRefusal('pages.home'),
  )
  await expect(build({ globals: [{ ...page, slug: 'menu', reorder: 'false' }] })).rejects.toThrow(
    reorderRefusal('globals.menu'),
  )
})

test('a disabled plugin registers the same collection and import map entries', async () => {
  const [enabled, disabled] = await Promise.all([build(), build({ disabled: true })])
  const registered = (config: typeof enabled) => ({
    collection: config.collections.some(({ slug }) => slug === 'git-pages-fields'),
    dependencies: Object.keys(config.admin.dependencies ?? {}),
  })

  expect(registered(disabled)).toEqual(registered(enabled))
  expect(registered(disabled).collection).toBe(true)
  expect(registered(disabled).dependencies.length).toBeGreaterThan(0)
})

test('saves to GitHub and schedules when both options are set', async () => {
  const token = 'github-token'
  const secret = 'a-secret-of-16-or-more'
  const config = await build({
    github: { branch: 'main', dir: 'apps/site', repo: 'acme/site', token },
    schedule: { secret },
  })

  expect(getRuntime(config)).toMatchObject({
    options: { schedule: { secret } },
    storage: { kind: 'github' },
  })
})

test('accepts an image field in a section', async () => {
  await expect(build(hero(imageField({ name: 'image' })))).resolves.toBeDefined()
})

test.each([
  ['about-us', 'about-us?draft=1'],
  ['/about-us?locale=es#team', '/about-us?locale=es&draft=1#team'],
  ['https://example.com/about-us', 'https://example.com/about-us?draft=1'],
])('the saved draft of a page shown at %s is at %s', async (url, draftUrl) => {
  const config = await build({ preview: { url: () => url } })

  expect(getRuntime(config).options.preview.draftUrl?.({ locale: null, slug: 'about-us' })).toBe(
    draftUrl,
  )
})

test('under next dev, a mistake in the other github options is still reported', async () => {
  vi.stubEnv('NODE_ENV', 'development')
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })

  await expect(build({ github: { repo: 'site', token: '' } })).rejects.toThrow(
    '[@dsfiguer/payload-git-pages] github.repo: "site" is not owner/name. Example: \'acme/site\'.',
  )
})

test('a missing token is accepted without NODE_ENV, as in the payload CLI, and refused in production', async () => {
  const github = { repo: 'acme/site', token: undefined }
  onTestFinished(() => {
    vi.unstubAllEnvs()
  })

  vi.stubEnv('NODE_ENV', undefined)
  await expect(build({ github })).resolves.toBeDefined()

  vi.stubEnv('NODE_ENV', 'production')
  await expect(build({ github })).rejects.toThrow(
    '[@dsfiguer/payload-git-pages] github.token: expected a string or a function, received undefined. Pass a token with Contents read and write on the repo.',
  )
})

const githubOptions = (): Record<string, unknown> => ({
  github: {
    author: () => null,
    branch: process.env.VERCEL_GIT_COMMIT_REF || 'main',
    repo: 'acme/site',
    token: 'github-token',
  },
})

const resolvedGitHub = async () => getRuntime(await build(githubOptions())).options.github

test('the documented github recipes resolve: branch from the deploy, author: () => null', async () => {
  vi.stubEnv('VERCEL_GIT_COMMIT_REF', 'feature/new-hero')
  expect((await resolvedGitHub())?.branch).toBe('feature/new-hero')
  vi.stubEnv('VERCEL_GIT_COMMIT_REF', '')
  const github = await resolvedGitHub()
  vi.unstubAllEnvs()

  expect(github?.branch).toBe('main')
  expect(github?.author?.({ user: null })).toBeNull()
})

const getInstallationToken = async (): Promise<string> => 'ghs_installation'

test('the documented GitHub App and Enterprise Server recipe resolves', async () => {
  const config = await build({
    github: {
      apiUrl: 'https://github.example.com/api/v3',
      branch: 'content',
      repo: 'acme/site',
      token: () => getInstallationToken(),
    },
  })
  const github = getRuntime(config).options.github

  expect(github?.apiUrl).toBe('https://github.example.com/api/v3')
  expect(github?.branch).toBe('content')
  expect(typeof github?.token).toBe('function')
})

test('links to the page list as Pages in a Website group above the other nav groups', async () => {
  const config = await build()

  expect(config.admin.components?.beforeNavLinks).toEqual([
    {
      clientProps: { disabled: false, group: 'Website', label: 'Pages' },
      path: '@dsfiguer/payload-git-pages/rsc#NavigationGroup',
    },
  ])
})
