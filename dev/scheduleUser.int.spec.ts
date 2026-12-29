import fs from 'node:fs/promises'
import path from 'node:path'

import { type AccessArgs, gitPages } from '@dsfiguer/payload-git-pages'
import { loadDraft } from '@dsfiguer/payload-git-pages/server'
import {
  buildConfig,
  type CollectionSlug,
  getPayload,
  handleEndpoints,
  type Payload,
  type PayloadRequest,
} from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, expect, onTestFinished, test, vi } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const rootDir = path.join(temporaryDirectory, 'schedule-user-site')
const scheduleSecret = 'schedule-user-secret'
const slot = process.env.PPW_SLOT ?? '0'
const gone = 'the user who scheduled it can no longer be found'
const refused = 'the user who scheduled it can no longer publish it'

/** The `access` option's answer, and the email the admin panel turns away; reset before each test. */
let accessRule: (args: AccessArgs) => boolean = () => true
let adminRefused: null | string = null

const config = buildConfig({
  // A collection without auth, so a draft file can name one.
  collections: [
    { slug: 'notes', fields: [{ name: 'text', type: 'text' }] },
    {
      slug: 'users',
      access: { admin: ({ req }) => req.user?.email !== adminRefused },
      auth: true,
      fields: [],
    },
    { slug: 'customers', auth: true, fields: [] },
  ],
  db: databaseAdapter({ postgresSchema: 'schedule_user' }),
  plugins: [
    gitPages({
      access: (args) => accessRule(args),
      pages: [
        { slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] },
        { slug: 'about', label: 'About', sections: [{ id: 'hero', type: 'hero' }] },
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
              // "For <email>" is valid only when that user is the one validating.
              validate: (value: unknown, { req }: { req: PayloadRequest }) => {
                const owner = typeof value === 'string' ? /^For (.+)$/.exec(value)?.[1] : undefined
                return (
                  !owner ||
                  (req.user?.email === owner && req.user.collection === 'users') ||
                  `Only ${owner} may publish this, not ${req.user?.email ?? 'a visitor'}`
                )
              },
            },
          ],
          label: 'Hero',
        },
      ],
    }),
  ],
  secret: 'test-secret',
  sharp,
  telemetry: false,
})

type User = { email: string; id: number | string; token: string }

let payload: Payload
let alice: User
let bob: User

const createUser = async (name: string): Promise<User> => {
  const email = `${name}-s${slot}@example.test`
  const password = 'test'
  await payload.delete({ collection: 'users', where: { email: { equals: email } } })
  const { id } = await payload.create({ collection: 'users', data: { email, password } })
  const { token } = await payload.login({ collection: 'users', data: { email, password } })
  return { email, id, token: token ?? '' }
}

type Answer = { body: Record<string, unknown>; status: number }

const request = async (
  method: 'GET' | 'POST',
  route: string,
  authorization: string,
  body?: unknown,
): Promise<Answer> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: { Authorization: authorization, 'Content-Type': 'application/json' },
      method,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return { body: (await response.json()) as Record<string, unknown>, status: response.status }
}

const as = (user: User): string => `JWT ${user.token}`

const publishAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()

/** Posts `heading` to a page's `action` route with the shas the editor would have loaded. */
const post = async (
  user: User,
  slug: string,
  action: 'draft' | 'schedule',
  heading: string,
): Promise<Answer> => {
  const { body } = await request('GET', `/pages/${slug}`, as(user))
  return request('POST', `/pages/${slug}/${action}`, as(user), {
    data: { sections: { hero: { heading } }, seo: {} },
    expectedDraftSha: body.draftSha,
    expectedSha: body.sha,
    ...(action === 'schedule' ? { publishAt } : {}),
  })
}

const schedule = async (user: User, slug: string, heading: string): Promise<void> => {
  expect(await post(user, slug, 'schedule', heading)).toMatchObject({ status: 200 })
}

const publishDue = async (): Promise<Record<string, unknown>> => {
  const runtime = getRuntime(payload.config)
  const { clock } = runtime
  runtime.clock = () => new Date(publishAt)
  try {
    return (await request('POST', '/publish-due', `Bearer ${scheduleSecret}`, {})).body
  } finally {
    runtime.clock = clock
  }
}

const liveFile = (slug: string): string => path.join(rootDir, `content/pages/${slug}.json`)
const draftFile = (slug: string): string => path.join(rootDir, `content/pages/_drafts/${slug}.json`)

const readJson = async (file: string): Promise<Record<string, unknown>> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the plugin writes JSON objects
  JSON.parse(await fs.readFile(file, 'utf8')) as Record<string, unknown>

/** Writes a scheduled draft by hand, over whatever the plugin stored for the page. */
const writeDraft = async (slug: string, fields: Record<string, unknown>): Promise<void> => {
  await fs.mkdir(path.dirname(draftFile(slug)), { recursive: true })
  await fs.writeFile(
    draftFile(slug),
    JSON.stringify({ base: null, content: { sections: {}, seo: {} }, publishAt, ...fields }),
  )
}

const contentOf = (heading: string, seo: Record<string, unknown> = {}) => ({
  sections: { hero: { heading } },
  seo,
})

const draftStateOf = async (slug: string): Promise<unknown> =>
  (await request('GET', `/pages/${slug}`, as(bob))).body.draft

beforeAll(async () => {
  payload = await getPayload({ config })
  alice = await createUser('alice')
  bob = await createUser('bob')
})

beforeEach(async () => {
  accessRule = () => true
  adminRefused = null
  await fs.rm(rootDir, { force: true, recursive: true })
  await fs.mkdir(path.join(rootDir, 'content/pages'), { recursive: true })
})

afterAll(async () => {
  await payload.destroy()
})

test('publish-due validates a scheduled draft as the user who scheduled it', async () => {
  await schedule(alice, 'home', `For ${alice.email}`)

  expect(await publishDue()).toMatchObject({ invalid: [], published: ['home'] })
  expect(await readJson(liveFile('home'))).toMatchObject(contentOf(`For ${alice.email}`))
})

test('publish-due validates as the scheduler, not as the user the field asks for', async () => {
  await schedule(alice, 'home', 'Hello')
  const draft = await readJson(draftFile('home'))
  await writeDraft('home', { ...draft, content: contentOf(`For ${bob.email}`) })

  expect(await publishDue()).toMatchObject({ invalid: ['home'], published: [] })
  expect(await draftStateOf('home')).toMatchObject({
    blocked: {
      summary: `Home: Hero → Heading: Only ${bob.email} may publish this, not ${alice.email}`,
    },
  })
})

test('a scheduled draft keeps only the collection and id of who scheduled it', async () => {
  await schedule(alice, 'home', 'Hello')

  expect((await readJson(draftFile('home'))).scheduledBy).toEqual({
    collection: 'users',
    id: alice.id,
  })
})

test('a scheduled draft is checked as whoever saved it last, who is the one checked then', async () => {
  await schedule(alice, 'home', 'Hello')

  await post(bob, 'home', 'draft', 'Changed')

  expect((await readJson(draftFile('home'))).scheduledBy).toEqual({
    collection: 'users',
    id: bob.id,
  })
})

test('a save by someone else brings back a page whose scheduler was deleted', async () => {
  const dave = await createUser('dave')
  await schedule(dave, 'home', 'Hello')
  await payload.delete({ id: dave.id, collection: 'users' })
  await publishDue()

  await post(alice, 'home', 'draft', 'Hello again')

  expect(await publishDue()).toMatchObject({ published: ['home'] })
})

test('removing the schedule drops who set it', async () => {
  await schedule(alice, 'home', 'Hello')
  const { draftSha } = (await request('GET', '/pages/home', as(alice))).body

  await request('POST', '/pages/home/unschedule', as(alice), { expectedDraftSha: draftSha })

  expect(await readJson(draftFile('home'))).toMatchObject({ publishAt: null, scheduledBy: null })
})

test('neither the live file nor the site gets who scheduled it', async () => {
  await schedule(alice, 'home', 'Hello')
  expect(await readJson(draftFile('home'))).toHaveProperty('scheduledBy.id', alice.id)

  const viewed = await loadDraft({
    headers: new Headers({ Authorization: as(alice) }),
    payload,
    slug: 'home',
  })
  expect(JSON.stringify(viewed)).not.toContain('scheduledBy')
  expect(JSON.stringify(await draftStateOf('home'))).not.toContain('scheduledBy')

  await publishDue()
  expect(await fs.readFile(liveFile('home'), 'utf8')).not.toContain('scheduledBy')
})

test('a hand-written scheduled draft without a scheduler is validated with no user', async () => {
  await writeDraft('home', { content: contentOf('Hello') })
  await writeDraft('about', { content: contentOf(`For ${alice.email}`) })

  expect(await publishDue()).toMatchObject({ invalid: ['about'], published: ['home'] })
  expect(await draftStateOf('about')).toMatchObject({
    blocked: {
      summary: `About: Hero → Heading: Only ${alice.email} may publish this, not a visitor`,
    },
  })
})

test('a draft whose scheduler was deleted needs review and is not published', async () => {
  const carol = await createUser('carol')
  await schedule(carol, 'home', 'Hello')
  await schedule(alice, 'about', 'Other')
  await payload.delete({ id: carol.id, collection: 'users' })

  expect(await publishDue()).toMatchObject({ invalid: ['home'], published: ['about'] })
  await expect(fs.access(liveFile('home'))).rejects.toThrow('ENOENT')
  expect(await draftStateOf('home')).toMatchObject({
    blocked: { reason: 'invalid', summary: gone },
  })
})

test.each<[string, () => Promise<{ collection: string; id: number | string }>]>([
  ['a collection that does not exist', async () => ({ collection: 'admins', id: alice.id })],
  ['a name every object has', async () => ({ collection: 'constructor', id: alice.id })],
  [
    'a collection without auth',
    async () => {
      const { id } = await payload.create({
        // Not in the generated types of the dev app, which the spec is checked against.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        collection: 'notes' as CollectionSlug,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        data: { text: 'Note' } as never,
      })
      return { collection: 'notes', id }
    },
  ],
  [
    'a collection whose users cannot open the admin',
    async () => {
      const { id } = await payload.create({
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as above
        collection: 'customers' as CollectionSlug,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        data: { email: `customer-s${slot}@example.test`, password: 'test' } as never,
      })
      return { collection: 'customers', id }
    },
  ],
  [
    'an id of the wrong type',
    async () => ({ collection: 'users', id: typeof alice.id === 'number' ? 'abc' : 7 }),
  ],
])('a scheduler naming %s is not loaded: the page needs review', async (_, referenceOf) => {
  await writeDraft('home', { content: contentOf('Hello'), scheduledBy: await referenceOf() })
  await schedule(alice, 'about', 'Other')

  expect(await publishDue()).toMatchObject({
    invalid: ['home'],
    published: ['about'],
    skipped: [],
  })
  expect(await draftStateOf('home')).toMatchObject({ blocked: { summary: gone } })
})

test.each([
  ['a string', 'alice'],
  ['without an id', { collection: 'users' }],
  ['with a collection that is no text', { collection: 1, id: 1 }],
  ['with an object as id', { collection: 'users', id: { equals: 1 } }],
])(
  'a scheduler written as %s makes the draft unreadable and the others publish',
  async (_, scheduledBy) => {
    await writeDraft('home', { content: contentOf('Hello'), scheduledBy })
    await schedule(alice, 'about', 'Other')

    expect(await publishDue()).toMatchObject({ published: ['about'], skipped: ['home'] })
    await expect(fs.access(liveFile('home'))).rejects.toThrow('ENOENT')
  },
)

test('an SEO error found at the due time names the SEO tab', async () => {
  await schedule(alice, 'home', 'Hello')
  const draft = await readJson(draftFile('home'))
  await writeDraft('home', { ...draft, content: contentOf('Hello', { canonical: 'no address' }) })

  expect(await publishDue()).toMatchObject({ invalid: ['home'], skipped: [] })
  expect(await draftStateOf('home')).toMatchObject({
    blocked: { summary: expect.stringMatching(/^Home: SEO → Canonical URL: /) },
  })
})

/** Alice schedules Home, Bob schedules About. */
const scheduleBoth = async (): Promise<void> => {
  await schedule(alice, 'home', 'Hello')
  await schedule(bob, 'about', 'Other')
}

test.each<[string, () => void]>([
  [
    'edit access',
    () => {
      accessRule = ({ action, req }) => !(action === 'edit' && req.user?.email === alice.email)
    },
  ],
  [
    'publish access',
    () => {
      accessRule = ({ action, req }) => !(action === 'publish' && req.user?.email === alice.email)
    },
  ],
  [
    'access to the admin panel',
    () => {
      adminRefused = alice.email
    },
  ],
])('a draft whose scheduler lost %s needs review and is not published', async (_, revoke) => {
  await scheduleBoth()
  // Also invalid by now: access is what is reported, as it is checked first.
  const draft = await readJson(draftFile('home'))
  await writeDraft('home', { ...draft, content: contentOf(`For ${bob.email}`) })
  revoke()

  expect(await publishDue()).toMatchObject({ invalid: ['home'], published: ['about'], skipped: [] })
  await expect(fs.access(liveFile('home'))).rejects.toThrow('ENOENT')
  expect(await draftStateOf('home')).toMatchObject({
    blocked: { reason: 'invalid', summary: refused },
  })
})

test('a scheduler who may still publish that page is enough, whatever else is refused', async () => {
  await schedule(alice, 'home', 'Hello')
  accessRule = ({ action, kind, page, req }) =>
    req.user?.email !== alice.email ||
    (action !== 'read' && kind === 'page' && page?.slug === 'home')

  expect(await publishDue()).toMatchObject({ invalid: [], published: ['home'] })
})

test('an access function that throws leaves that page for the next run and publishes the others', async () => {
  const logged = vi.spyOn(payload.logger, 'error').mockImplementation(() => {})
  onTestFinished(() => logged.mockRestore())
  await scheduleBoth()
  accessRule = ({ req }) => {
    if (req.user?.email === alice.email) {
      throw new Error('The directory is down')
    }
    return true
  }

  expect(await publishDue()).toMatchObject({ invalid: [], published: ['about'], skipped: ['home'] })
  await expect(fs.access(liveFile('home'))).rejects.toThrow('ENOENT')
  expect((await readJson(draftFile('home'))).blocked).toBeNull()
  expect(logged).toHaveBeenCalledWith(
    expect.objectContaining({ msg: expect.stringContaining('page "home"') }),
  )

  accessRule = () => true
  expect(await publishDue()).toMatchObject({ published: ['home'], skipped: [] })
})

test('a save by another publisher brings back a page whose scheduler lost access', async () => {
  await schedule(alice, 'home', 'Hello')
  accessRule = ({ req }) => req.user?.email !== alice.email
  expect(await publishDue()).toMatchObject({ invalid: ['home'] })

  expect(await post(bob, 'home', 'draft', 'Hello')).toMatchObject({
    body: { draft: { blocked: null }, saved: true },
    status: 200,
  })

  expect(await publishDue()).toMatchObject({ published: ['home'] })
})

test('a draft without a scheduler is published whatever `access` says of users', async () => {
  await writeDraft('home', { content: contentOf('Hello') })
  accessRule = () => false

  expect(await publishDue()).toMatchObject({ invalid: [], published: ['home'] })
})
