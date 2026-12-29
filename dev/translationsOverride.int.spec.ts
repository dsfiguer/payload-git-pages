/** The host's `i18n.translations['git-pages']` in place of the plugin's English. */

import path from 'node:path'

import { type GitPagesTranslations, gitPages } from '@dsfiguer/payload-git-pages'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { en } from 'payload/i18n/en'
import { es } from 'payload/i18n/es'
import { afterAll, beforeAll, expect, test } from 'vitest'

import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

const spanish: Partial<GitPagesTranslations> = {
  errorNotFound: 'No existe la página {{slug}}.',
  saveDraft: 'Guardar borrador',
}

const config = buildConfig({
  db: databaseAdapter(),
  i18n: {
    supportedLanguages: { en, es },
    translations: {
      en: { 'git-pages': { saveDraft: 'Save for later' } },
      es: { 'git-pages': spanish },
    },
  },
  plugins: [
    gitPages({
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      rootDir: path.join(temporaryDirectory, 'translations-override-site'),
      schedule: { secret: 'test-schedule-secret' },
      sections: [{ slug: 'hero', fields: [{ name: 'heading', type: 'text' }], label: 'Hero' }],
    }),
  ],
  secret: 'test-secret',
  telemetry: false,
})

let payload: Payload
let token: string

/** The error message a plugin endpoint answers to an admin using `language`. */
const messageIn = async (language: string, route: string): Promise<unknown> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages${route}`, {
      headers: { 'Accept-Language': language, Authorization: `JWT ${token}` },
    }),
  })
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- every plugin endpoint answers a JSON object
  return ((await response.json()) as { message?: unknown }).message
}

beforeAll(async () => {
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  token = (await payload.login({ collection: 'users', data: devUser })).token ?? ''
})

afterAll(async () => {
  await payload.destroy()
})

test('the host translates a string, and the others stay English', async () => {
  expect(await messageIn('es', '/pages/nope')).toBe('No existe la página nope.')
  expect(await messageIn('es', '/publish-due')).toBe('The publish-due secret is wrong.')
  expect(await messageIn('en', '/pages/nope')).toBe('No page nope.')
})

test('the host changes an English string and keeps the rest', async () => {
  const { translations } = (await config).i18n

  expect(translations).toMatchObject({
    en: { 'git-pages': { publishNow: 'Publish now', saveDraft: 'Save for later' } },
    es: { 'git-pages': { publishNow: 'Publish now', saveDraft: 'Guardar borrador' } },
  })
})
