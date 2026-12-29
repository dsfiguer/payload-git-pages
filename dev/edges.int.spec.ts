import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { gitPages } from '@dsfiguer/payload-git-pages'
import {
  buildConfig,
  getPayload,
  handleEndpoints,
  type Payload,
} from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import { findDocument } from '../src/pages/deps.js'
import { getRuntime } from '../src/runtime.js'
import { loadPage } from '../src/server/load.js'
import { flattenForEditor } from '../src/shared/content.js'
import { createLocalStorage } from '../src/storage/local.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'edges-site')
const mediaDir = path.join(rootDir, 'public/content-media')
const scheduleSecret = 'edges-schedule-secret'
const publishAt = '2999-01-01T00:00:00.000Z'

let accessAnswer: unknown = true
let brokenHeading: null | string = null

const config = buildConfig({
  db: databaseAdapter(),
  plugins: [
    gitPages({
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a JavaScript config may return anything
      access: () => accessAnswer as boolean,
      globals: [{ slug: 'menu', label: 'Menu', sections: [{ id: 'hero', type: 'hero' }] }],
      pages: [
        {
          slug: 'about',
          label: 'About',
          sections: [
            { id: 'hero', type: 'hero' },
            { id: 'list', type: 'list' },
          ],
        },
        { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] },
        {
          slug: 'news',
          label: 'News',
          sections: [
            { id: 'hero', type: 'hero' },
            { id: 'body', type: 'translated' },
          ],
        },
      ],
      rootDir,
      schedule: { secret: scheduleSecret },
      sections: [
        {
          slug: 'hero',
          fields: [
            {
              name: 'heading',
              type: 'text',
              localized: true,
              validate: (value: null | string | string[] | undefined): string | true => {
                if (brokenHeading !== null && value === brokenHeading) {
                  throw new Error('The validation service is down')
                }
                return true
              },
            },
          ],
          label: 'Hero',
        },
        {
          slug: 'list',
          fields: [
            { name: 'link', type: 'group', fields: [{ name: 'label', type: 'text' }] },
            { name: 'items', type: 'array', fields: [{ name: 'title', type: 'text' }] },
            {
              name: 'quotes',
              type: 'blocks',
              blocks: [{ slug: 'quote', fields: [{ name: 'text', type: 'text' }] }],
            },
          ],
          label: 'List',
        },
        {
          slug: 'translated',
          fields: [
            { name: 'note', type: 'text' },
            {
              name: 'contact',
              type: 'group',
              fields: [{ name: 'phone', type: 'text' }],
              localized: true,
            },
            {
              name: 'rows',
              type: 'array',
              fields: [{ name: 'title', type: 'text', localized: true }],
            },
            {
              name: 'cards',
              type: 'array',
              fields: [{ name: 'text', type: 'text' }],
              localized: true,
            },
            { name: 'data', type: 'json', localized: true },
            { name: 'link', type: 'group', fields: [{ name: 'label', type: 'text' }] },
          ],
          label: 'Translated',
        },
      ],
    }),
  ],
  secret: 'test-secret',
  sharp,
  telemetry: false,
})

let payload: Payload
let token: string

const send = (
  method: 'GET' | 'POST',
  route: string,
  body?: BodyInit,
  headers: Record<string, string> = {},
): Promise<Response> =>
  handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: {
        Authorization: `JWT ${token}`,
        'Content-Type': 'application/json',
        ...headers,
      },
      method,
      ...(body === undefined ? {} : { body }),
    }),
  })

type Answer = { body: Record<string, unknown>; status: number }

const request = async (
  method: 'GET' | 'POST',
  route: string,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<Answer> => {
  const response = await send(
    method,
    route,
    body === undefined ? undefined : JSON.stringify(body),
    headers,
  )
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- these endpoints answer a JSON object
  return { body: (await response.json()) as Record<string, unknown>, status: response.status }
}

const fileOf = (slug: string): string => path.join(rootDir, `content/pages/${slug}.json`)
const draftOf = (slug: string): string => path.join(rootDir, `content/pages/_drafts/${slug}.json`)

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await fs.readFile(file, 'utf8'))

const writePage = async (slug: string, content: unknown): Promise<void> => {
  await fs.mkdir(path.dirname(fileOf(slug)), { recursive: true })
  await fs.writeFile(fileOf(slug), typeof content === 'string' ? content : JSON.stringify(content))
}

const saveBody = async (slug: string, heading: string, extra: Record<string, unknown> = {}) => {
  const { body } = await request('GET', `/pages/${slug}`)
  return {
    data: { sections: { hero: { heading } }, seo: {} },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    ...extra,
  }
}

const schedule = async (slug: string, heading: string): Promise<Answer> =>
  request('POST', `/pages/${slug}/schedule`, await saveBody(slug, heading, { note: '', publishAt }))

const publishDue = async (): Promise<Answer> => {
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  runtime.clock = () => new Date(publishAt)
  try {
    return await request('POST', '/publish-due', {}, { Authorization: `Bearer ${scheduleSecret}` })
  } finally {
    runtime.clock = clock
  }
}

const gitIn = (folder: string, ...args: string[]): string =>
  execFileSync(
    'git',
    ['-C', folder, '-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args],
    { encoding: 'utf8' },
  ).trim()

const commitSite = (message: string): string => {
  gitIn(rootDir, 'add', '.')
  gitIn(rootDir, 'commit', '-q', '-m', message)
  return gitIn(rootDir, 'rev-parse', 'HEAD')
}

const muteErrors = () => {
  const logged = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
  onTestFinished(() => {
    logged.mockRestore()
  })
  return logged
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
})

beforeEach(async () => {
  accessAnswer = true
  brokenHeading = null
  await fs.rm(rootDir, { force: true, recursive: true })
  await writePage('home', { sections: { hero: { heading: 'Welcome' } }, seo: {} })
  await writePage('about', { sections: { hero: { heading: 'Us' } }, seo: {} })
})

afterAll(async () => {
  await payload.destroy()
})

test('versions are listed when git shows signatures in its log', async () => {
  gitIn(rootDir, 'init', '-q')
  const key = path.join(temporaryDirectory, 'edges-signing-key')
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key])
  gitIn(rootDir, 'config', 'gpg.format', 'ssh')
  gitIn(rootDir, 'config', 'user.signingkey', key)
  gitIn(rootDir, 'config', 'commit.gpgsign', 'true')
  gitIn(rootDir, 'config', 'log.showSignature', 'true')
  const sha = commitSite('Signed')

  const { body } = await request('GET', '/pages/home/versions')

  expect(body.versions).toMatchObject([{ id: sha, message: 'Signed' }])
  expect((await request('GET', `/pages/home/versions/${sha}`)).status).toBe(200)
})

test('a folder name with glob characters lists the commits of its own file only', async () => {
  const folder = path.join(temporaryDirectory, 'edges-glob')
  await fs.mkdir(path.join(folder, 'c*'), { recursive: true })
  await fs.mkdir(path.join(folder, 'cx'))
  gitIn(folder, 'init', '-q')
  for (const name of ['c*', 'cx']) {
    // oxlint-disable-next-line no-await-in-loop -- one commit after the other
    await fs.writeFile(path.join(folder, name, 'home.json'), '{}')
    gitIn(folder, 'add', '.')
    gitIn(folder, 'commit', '-q', '-m', `Add ${name}`)
  }

  const log = await createLocalStorage({ rootDir: folder }).log('c*/home.json', 10)

  expect(log.map(({ message }) => message)).toEqual(['Add c*'])
})

test('a version of a repository with SHA-256 commit ids can be opened', async () => {
  gitIn(rootDir, 'init', '-q', '--object-format=sha256')
  const sha = commitSite('Add pages')

  expect(await request('GET', `/pages/home/versions/${sha}`)).toMatchObject({
    body: { content: { sections: { hero: { heading: 'Welcome' } } } },
    status: 200,
  })
})

test('a version whose file was not readable cannot be opened or restored as an empty page', async () => {
  gitIn(rootDir, 'init', '-q')
  await writePage('home', '<<<<<<< HEAD\n{}')
  const broken = commitSite('A merge conflict')
  await writePage('home', { sections: { hero: { heading: 'Repaired' } }, seo: {} })
  commitSite('Repair')
  const message = 'The page file of this version cannot be read.'

  expect(await request('GET', `/pages/home/versions/${broken}`)).toMatchObject({
    body: { message },
    status: 404,
  })
  const restored = await request(
    'POST',
    '/pages/home/publish',
    await saveBody('home', 'Hi', { from: broken, note: '' }),
  )
  expect(restored).toMatchObject({ body: { errors: { data: message } }, status: 400 })
  expect(await readJson(fileOf('home'))).toMatchObject({
    sections: { hero: { heading: 'Repaired' } },
  })
})

test.each([
  ['a list', '[]'],
  ['null', 'null'],
  ['text', '"home"'],
  ['sections as a list', '{ "sections": [{ "heading": "Welcome" }] }'],
])('a page file that is JSON but holds %s is unreadable, not an empty page', async (_, text) => {
  await writePage('home', text)

  expect((await request('GET', '/pages/home')).body).toMatchObject({
    status: 'unreadable',
    unreadable: true,
  })
  expect((await request('GET', '/pages')).body).toMatchObject({
    pages: [{ slug: 'about' }, { slug: 'home', status: 'unreadable' }, { slug: 'news' }],
  })
  await expect(loadPage({ payload, slug: 'home' })).rejects.toThrow(
    `[@dsfiguer/payload-git-pages] ${fileOf('home')} is not a page or global file. Fix the file or restore it from git.`,
  )
})

test('keys beside sections and seo are kept through a draft and a publish, and are named', async () => {
  await writePage('home', {
    $schema: '../page.schema.json',
    sections: { hero: { heading: 'Welcome' } },
    seo: {},
  })
  expect((await request('GET', '/pages/home')).body).toMatchObject({ orphaned: ['$schema'] })

  await request('POST', '/pages/home/publish', await saveBody('home', 'Hello', { note: '' }))
  const unchanged = await request('POST', '/pages/home/draft', await saveBody('home', 'Hello'))
  expect(unchanged.body).toMatchObject({ draft: null, saved: false })

  await request('POST', '/pages/home/draft', await saveBody('home', 'Draft'))
  expect((await request('GET', '/pages/home')).body).toMatchObject({
    content: { $schema: '../page.schema.json' },
  })
  await request('POST', '/pages/home/publish', await saveBody('home', 'New', { note: '' }))
  expect(await readJson(fileOf('home'))).toMatchObject({
    $schema: '../page.schema.json',
    sections: { hero: { heading: 'New' } },
  })
})

test('keys no field shows are kept in groups and rows, also in rows without an id, and are named', async () => {
  await writePage('about', {
    sections: {
      list: {
        items: [
          { icon: 'pen', title: 'Design' },
          { icon: 'hammer', title: 'Build' },
        ],
        link: { id: 'yt1', label: 'Call', tracking: 'x1' },
      },
    },
  })
  const { body } = await request('GET', '/pages/about')
  expect(body).toMatchObject({
    orphaned: ['sections.list.link.id', 'sections.list.link.tracking', 'sections.list.items.icon'],
  })
  const stored: unknown = JSON.parse(JSON.stringify(body.content))
  expect(stored).toMatchObject({
    sections: { list: { items: [{ id: expect.any(String) }, { id: expect.any(String) }] } },
  })
  const [design, build] = Object(stored).sections.list.items

  const published = await request('POST', '/pages/about/publish', {
    data: {
      sections: {
        hero: { heading: null },
        list: {
          items: [
            { id: build.id, title: 'Built' },
            { id: 'new', title: 'New' },
            { id: design.id, title: 'Design' },
          ],
          link: { label: 'Ring' },
        },
      },
      seo: {},
    },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    note: '',
  })

  expect(published.status).toBe(200)
  expect(await readJson(fileOf('about'))).toMatchObject({
    sections: {
      list: {
        items: [
          { icon: 'hammer', title: 'Built' },
          { id: 'new', title: 'New' },
          { icon: 'pen', title: 'Design' },
        ],
        link: { id: 'yt1', label: 'Ring', tracking: 'x1' },
      },
    },
  })
})

const quotes = [
  { blockType: 'gone', id: 'g1', words: 'First' },
  { blockType: 'quote', id: 'q1', text: 'One' },
  { blockType: 'gone', id: 'g2', words: 'Second' },
  { blockType: 'quote', id: 'q2', text: 'Two' },
]

test('a save that leaves out a list holding a removed block type succeeds', async () => {
  await writePage('about', { sections: { list: { quotes } } })

  const published = await request('POST', '/pages/about/publish', {
    ...(await saveBody('about', 'Us')),
    note: '',
  })

  expect(published.status).toBe(200)
  expect(await readJson(fileOf('about'))).toMatchObject({ sections: { list: { quotes } } })
})

test('the editor is given no rows of a removed block type, which its form cannot hold', async () => {
  await writePage('about', { sections: { list: { quotes } } })
  const { options } = getRuntime(payload.config)
  const page = findDocument(options, 'about')!

  const data = flattenForEditor(page, options.sections, await readJson(fileOf('about')))

  expect(data.sections.list).toMatchObject({ quotes: [{ id: 'q1' }, { id: 'q2' }] })
  expect(Object(data.sections.list).quotes).toHaveLength(2)
})

test('rows of a removed block type are named, and stay in place through a publish', async () => {
  await writePage('about', { sections: { list: { quotes } } })
  const { body } = await request('GET', '/pages/about')
  expect(body).toMatchObject({ orphaned: ['sections.list.quotes.gone'] })

  const published = await request('POST', '/pages/about/publish', {
    data: {
      sections: {
        hero: { heading: null },
        list: {
          quotes: [
            { blockType: 'quote', id: 'q2', text: 'Two, edited' },
            { blockType: 'quote', id: 'q1', text: 'One' },
          ],
        },
      },
      seo: {},
    },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    note: '',
  })

  expect(published.status).toBe(200)
  expect(await readJson(fileOf('about'))).toMatchObject({
    sections: {
      list: {
        quotes: [quotes[0], { id: 'q2', text: 'Two, edited' }, { id: 'q1' }, quotes[2]],
      },
    },
  })
})

test.each([
  ['left empty', { label: null }, 'Call us'],
  ['filled in', { label: 'Ring' }, { label: 'Ring' }],
])(
  'text stored where the code now has a group is named, and with the group %s the file holds what was chosen',
  async (_, link, stored) => {
    await writePage('about', { sections: { list: { link: 'Call us' } } })
    const { body } = await request('GET', '/pages/about')
    expect(body).toMatchObject({ orphaned: ['sections.list.link'] })

    await request('POST', '/pages/about/publish', {
      data: { sections: { hero: { heading: null }, list: { link } }, seo: {} },
      expectedDraftSha: body.draftSha,
      expectedSha: body.sha,
      note: '',
    })

    expect(await readJson(fileOf('about'))).toMatchObject({ sections: { list: { link: stored } } })
  },
)

test('a theme or SEO in the file of a global, which has neither, is kept and named', async () => {
  const file = path.join(rootDir, 'content/globals/menu.json')
  const extra = { seo: { title: 'Menu' }, theme: 'dark' }
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify({ ...extra, sections: { hero: { heading: 'Old' } } }))
  const { body } = await request('GET', '/globals/menu')
  expect(body).toMatchObject({ orphaned: ['seo', 'theme'] })

  await request('POST', '/globals/menu/publish', {
    data: { sections: { hero: { heading: 'New' } } },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    note: '',
  })

  expect(await readJson(file)).toEqual({ ...extra, sections: { hero: { heading: 'New' } } })
})

test('publish-due publishes the other pages when checking one throws, and logs that one', async () => {
  const logged = muteErrors()
  await schedule('about', 'Broken')
  await schedule('home', 'Scheduled')
  brokenHeading = 'Broken'

  expect(await publishDue()).toMatchObject({
    body: { published: ['home'], skipped: ['about'] },
    status: 200,
  })
  expect(await readJson(fileOf('home'))).toMatchObject({
    sections: { hero: { heading: 'Scheduled' } },
  })
  expect(logged).toHaveBeenCalledWith(
    expect.objectContaining({ msg: expect.stringContaining('page "about"') }),
  )

  brokenHeading = null
  expect((await publishDue()).body).toMatchObject({ published: ['about'], skipped: [] })
})

test('publish-due accepts the bearer scheme in any case', async () => {
  const { status } = await request(
    'POST',
    '/publish-due',
    {},
    { Authorization: `bearer ${scheduleSecret}` },
  )

  expect(status).toBe(200)
})

test('restoring a version equal to a scheduled draft takes the schedule away', async () => {
  gitIn(rootDir, 'init', '-q')
  await writePage('home', { sections: { hero: { heading: 'Old' } }, seo: {} })
  const old = commitSite('Old')
  await writePage('home', { sections: { hero: { heading: 'Welcome' } }, seo: {} })
  expect((await schedule('home', 'Old')).status).toBe(200)

  const restored = await request(
    'POST',
    '/pages/home/draft',
    await saveBody('home', 'Old', { from: old }),
  )

  expect(restored.body).toMatchObject({ draft: { publishAt: null }, saved: true })
  expect((await publishDue()).body).toMatchObject({ published: [] })
})

test('saving a blocked draft without a change clears the block', async () => {
  await schedule('home', 'Scheduled')
  const draft = await fs.readFile(draftOf('home'), 'utf8')
  await fs.writeFile(
    draftOf('home'),
    draft.replace('"blocked": null', '"blocked": { "reason": "invalid", "summary": "Old rule" }'),
  )
  expect((await request('GET', '/pages/home')).body).toMatchObject({ status: 'needs-review' })

  await request('POST', '/pages/home/draft', await saveBody('home', 'Scheduled'))

  expect((await request('GET', '/pages/home')).body).toMatchObject({ status: 'scheduled' })
  expect((await publishDue()).body).toMatchObject({ published: ['home'] })
})

test('a hand-written draft whose publish time has no time zone is unreadable, and left alone', async () => {
  await writePage('home', { sections: { hero: { heading: 'Old' } }, seo: {} })
  await fs.mkdir(path.dirname(draftOf('home')), { recursive: true })
  await fs.writeFile(
    draftOf('home'),
    JSON.stringify({
      content: { sections: { hero: { heading: 'New' } }, seo: {} },
      publishAt: '2000-01-01T00:00:00',
    }),
  )

  const { body } = await request('GET', '/pages/home')
  expect(body).toMatchObject({ draft: null, draftSha: expect.any(String), status: 'draft' })
  expect((await publishDue()).body).toMatchObject({ published: [], skipped: ['home'] })
  expect(await readJson(fileOf('home'))).toMatchObject({ sections: { hero: { heading: 'Old' } } })
})

/** Changes the draft file by hand, as a run that found the draft invalid would have. */
const markInvalid = async (slug: string): Promise<void> => {
  const draft = await fs.readFile(draftOf(slug), 'utf8')
  await fs.writeFile(
    draftOf(slug),
    draft.replace('"blocked": null', '"blocked": { "reason": "invalid", "summary": "Old rule" }'),
  )
}

test.each([
  ['the live page changed', async () => expect((await publishDue()).status).toBe(200)],
  ['it was invalid and the live page then changed', () => markInvalid('home')],
])(
  'saving a draft blocked because %s keeps it blocked until it is scheduled again',
  async (_, block) => {
    await writePage('home', { sections: { hero: { heading: 'Old' } }, seo: {} })
    await schedule('home', 'Scheduled')
    await writePage('home', { sections: { hero: { heading: 'Changed outside' } }, seo: {} })
    await block()

    const saved = await request('POST', '/pages/home/draft', await saveBody('home', 'Edited'))

    expect(saved.body).toMatchObject({ draft: { blocked: { reason: 'changed' } }, saved: true })
    expect((await request('GET', '/pages/home')).body).toMatchObject({ status: 'needs-review' })
    const again = await request('POST', '/pages/home/draft', await saveBody('home', 'Edited'))
    expect(again.body).toMatchObject({ draft: { blocked: { reason: 'changed' } }, saved: false })
    expect((await publishDue()).body).toMatchObject({ blocked: ['home'], published: [] })
    expect(await readJson(fileOf('home'))).toMatchObject({
      sections: { hero: { heading: 'Changed outside' } },
    })

    await schedule('home', 'Edited')
    expect((await publishDue()).body).toMatchObject({ published: ['home'] })
  },
)

const menuFile = path.join(rootDir, 'content/globals/menu.json')
const menuDraft = path.join(rootDir, 'content/globals/_drafts/menu.json')

/** Schedules About, Home and the menu global, which has a live file already. */
const scheduleAll = async (): Promise<void> => {
  await fs.mkdir(path.dirname(menuFile), { recursive: true })
  await fs.writeFile(menuFile, JSON.stringify({ sections: { hero: { heading: 'Old' } } }))
  await schedule('about', 'New about')
  await schedule('home', 'New home')
  const { body } = await request('GET', '/globals/menu')
  const scheduled = await request('POST', '/globals/menu/schedule', {
    data: { sections: { hero: { heading: 'New menu' } } },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    publishAt,
  })
  expect(scheduled.status).toBe(200)
}

/** Takes away write access to `folder` until the returned function runs or the test ends. */
const lockFolder = async (folder: string): Promise<() => Promise<void>> => {
  const unlock = () => fs.chmod(folder, 0o755)
  await fs.chmod(folder, 0o555)
  onTestFinished(unlock)
  return unlock
}

/** The slugs `hooks.afterPublish` runs for during this test. */
const publishedHooks = (): string[] => {
  const { hooks } = getRuntime(payload.config).options
  const { afterPublish } = hooks
  const slugs: string[] = []
  hooks.afterPublish = ({ slug }) => void slugs.push(slug)
  onTestFinished(() => {
    hooks.afterPublish = afterPublish
  })
  return slugs
}

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false,
  )

test('on local files, a page that cannot be written does not hold back the others', async () => {
  const logged = muteErrors()
  const hooked = publishedHooks()
  await scheduleAll()
  const unlock = await lockFolder(path.dirname(menuFile))

  expect(await publishDue()).toMatchObject({
    body: { published: ['about', 'home'], skipped: ['menu'] },
    status: 200,
  })
  expect(hooked).toEqual(['about', 'home'])
  expect(await exists(draftOf('about'))).toBe(false)
  expect(await exists(draftOf('home'))).toBe(false)
  expect(await exists(menuDraft)).toBe(true)
  expect(logged).toHaveBeenCalledWith(
    expect.objectContaining({ msg: expect.stringContaining('global "menu"') }),
  )

  // Nothing but the unwritable one left: the run fails, so the scheduler that calls it notices.
  expect(await publishDue()).toMatchObject({ body: { code: 'write-denied' }, status: 503 })

  await unlock()
  expect((await publishDue()).body).toMatchObject({ published: ['menu'], skipped: [] })
  expect(hooked).toEqual(['about', 'home', 'menu'])
})

test('on local files, every page a run cannot write is logged', async () => {
  const logged = muteErrors()
  await scheduleAll()
  await lockFolder(path.dirname(fileOf('home')))
  await lockFolder(path.dirname(menuFile))

  expect((await publishDue()).status).toBe(503)
  for (const document of ['page "about"', 'page "home"', 'global "menu"']) {
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({
        msg: expect.stringContaining(`Writing the scheduled ${document} failed`),
      }),
    )
  }
})

test('on local files, two runs at once publish each page once', async () => {
  muteErrors()
  const hooked = publishedHooks()
  await scheduleAll()
  // Each call restores the clock it found, so two at once would leave the later one behind.
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  onTestFinished(() => {
    runtime.clock = clock
  })

  await Promise.all([publishDue(), publishDue()])

  expect(hooked.filter((slug) => slug === 'about')).toHaveLength(1)
  expect(hooked.filter((slug) => slug === 'home')).toHaveLength(1)
  expect(hooked.filter((slug) => slug === 'menu')).toHaveLength(1)
})

test('on local files, a page written while its draft cannot be removed is published once', async () => {
  const logged = muteErrors()
  const hooked = publishedHooks()
  await scheduleAll()
  const unlock = await lockFolder(path.dirname(menuDraft))

  expect((await publishDue()).body).toMatchObject({ published: ['about', 'home', 'menu'] })
  expect(await readJson(menuFile)).toMatchObject({ sections: { hero: { heading: 'New menu' } } })
  expect(hooked).toEqual(['about', 'home', 'menu'])
  expect(logged).toHaveBeenCalledWith(
    expect.objectContaining({
      msg: expect.stringContaining('global "menu" went live, but its draft could not be removed'),
    }),
  )
  expect((await publishDue()).status).toBe(503)

  await unlock()
  // The live file already holds the draft, which is no reason for a review.
  expect((await publishDue()).body).toMatchObject({ blocked: [], published: ['menu'] })
  expect(await exists(menuDraft)).toBe(false)
})

test('an access function that answers something other than true refuses', async () => {
  accessAnswer = { author: { equals: 1 } }

  expect((await request('GET', '/pages/home')).status).toBe(403)
  expect((await request('GET', '/pages')).status).toBe(403)
})

test.each(['png', 'jpeg', 'avif'] as const)(
  'a %s cut off halfway is a bad image',
  async (format) => {
    const pixels = Buffer.from(Array.from({ length: 300 * 300 * 3 }, (_, i) => (i * 7919) % 256))
    const whole = await sharp(pixels, { raw: { channels: 3, height: 300, width: 300 } })
      .toFormat(format)
      .toBuffer()

    const response = await send(
      'POST',
      '/media',
      new Uint8Array(whole.subarray(0, whole.length / 2)),
      { 'Content-Type': `image/${format}` },
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ code: 'bad-image' })
  },
)

test('images put in the media folder by hand are offered whatever the case of their extension', async () => {
  await fs.mkdir(mediaDir, { recursive: true })
  for (const name of ['Photo.JPG', 'notes.constructor', 'notes.txt', 'team.jpeg']) {
    // oxlint-disable-next-line no-await-in-loop -- a few small files
    await fs.writeFile(path.join(mediaDir, name), 'image')
  }

  expect((await request('GET', '/media')).body).toEqual({ files: ['Photo.JPG', 'team.jpeg'] })
  const image = await send('GET', '/media/Photo.JPG')
  expect(image.headers.get('content-type')).toBe('image/jpeg')
  expect((await send('GET', '/media/notes.constructor')).status).toBe(404)
})

test('only an image named by its content is cached for good', async () => {
  const bytes = new Uint8Array(
    await sharp({ create: { background: '#336699', channels: 3, height: 2, width: 2 } })
      .png()
      .toBuffer(),
  )
  const upload = await send('POST', '/media', bytes, { 'Content-Type': 'image/png' })
  const uploaded: unknown = await upload.json()
  expect(uploaded).toMatchObject({ src: expect.any(String) })
  const [name = ''] = await fs.readdir(mediaDir)
  await fs.writeFile(path.join(mediaDir, 'logo.png'), bytes)
  const cacheOf = async (file: string) =>
    (await send('GET', `/media/${file}`)).headers.get('cache-control')

  expect(await cacheOf(name)).toBe('private, max-age=31536000, immutable')
  expect(await cacheOf('logo.png')).toBe('private, no-cache')
})

/** A page saved while the site had languages, which this config no longer has. */
const translatedNews = {
  sections: {
    body: {
      cards: { en: [{ id: 'c', text: 'Card' }], es: [{ id: 'd', text: 'Tarjeta' }] },
      contact: { en: { phone: '1' }, es: { fax: '3', phone: '2' } },
      data: { en: { x: 1 }, es: { x: 2 } },
      link: { cta: { label: 'Kept' }, label: 'Plain' },
      // No longer localized either.
      note: { en: 'Note', es: 'Nota' },
      rows: [{ id: 'a', title: { en: 'First', es: 'Primero' } }],
    },
    hero: { heading: { es: 'Noticias' } },
  },
  seo: { description: { en: '', es: 'Todo' }, title: { en: 'News', es: 'Noticias' } },
}

const spanishNews = {
  body: {
    cards: [{ id: 'd', text: 'Tarjeta' }],
    contact: { fax: '3', phone: '2' },
    data: { x: 2 },
    link: { cta: { label: 'Kept' }, label: 'Plain' },
    note: 'Nota',
    rows: [{ id: 'a', title: 'Primero' }],
  },
  hero: { heading: 'Noticias' },
}

test('without localization a page shows the stored language that has most of it', async () => {
  await writePage('news', translatedNews)

  const loaded = await loadPage({ payload, slug: 'news' })

  expect(loaded?.content.sections).toEqual(spanishNews)
  expect(loaded?.content.seo).toMatchObject({ description: 'Todo', title: 'Noticias' })
})

test('without localization a page stored by language can be edited and published', async () => {
  await writePage('news', translatedNews)
  const { body } = await request('GET', '/pages/news')
  expect(body).toMatchObject({ content: { sections: spanishNews } })

  const published = await request('POST', '/pages/news/publish', {
    data: {
      sections: { ...spanishNews, hero: { heading: 'Novedades' } },
      seo: { title: 'Noticias' },
    },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    note: '',
  })

  expect(published.status).toBe(200)
  expect(await readJson(fileOf('news'))).toMatchObject({
    sections: { ...spanishNews, hero: { heading: 'Novedades' } },
    seo: { title: 'Noticias' },
  })
})

test('without localization a field missing in the language shown has the value of another', async () => {
  await writePage('news', {
    sections: {
      body: { note: { en: 'Note' }, rows: [{ id: 'a', title: { en: 'First', es: 'Primero' } }] },
      hero: { heading: { en: 'News', es: 'Noticias' } },
    },
    seo: { title: { es: 'Noticias' } },
  })

  const loaded = await loadPage({ payload, slug: 'news' })

  // Two values each: the first language by name.
  expect(loaded?.content.sections).toMatchObject({
    body: { note: 'Note', rows: [{ title: 'First' }] },
    hero: { heading: 'News' },
  })
  expect(loaded?.content.seo.title).toBe('Noticias')
})

test('an object in a text field that was never stored by language is not read as one', async () => {
  await writePage('news', {
    sections: { body: { note: { alt: 'Text', url: '/news' } }, hero: { heading: 'News' } },
  })

  expect((await request('GET', '/pages/news')).body).toMatchObject({
    content: { sections: { body: { note: { alt: 'Text', url: '/news' } } } },
  })
  expect((await loadPage({ payload, slug: 'news' }))?.content.sections.body?.note).toBe('')
})

test('the light/dark setting a page stored earlier is dropped, not reported', async () => {
  const file = path.join(rootDir, 'content/pages/home.json')
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify({ sections: { hero: { heading: 'Old' } }, theme: 'dark' }))
  const { body } = await request('GET', '/pages/home')

  expect(body).toMatchObject({ orphaned: [] })
  expect(body.content).not.toHaveProperty('theme')
})
