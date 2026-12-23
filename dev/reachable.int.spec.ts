/** The server's check that the preview URL answers, against two local sites. */

import { createServer, type Server } from 'node:http'

import { gitPages } from '@dsfiguer/payload-git-pages'
import { buildConfig, getPayload, handleEndpoints, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'

import { getRuntime } from '../src/runtime.js'
import { devUser } from './helpers/credentials.js'
import { databaseAdapter } from './helpers/databaseAdapter.js'
import { ensureDevUser } from './helpers/ensureDevUser.js'

/** A local web server that records the paths it is asked for. */
const startSite = async (answer: (path: string) => { location?: string; status: number }) => {
  const paths: string[] = []
  const server: Server = createServer((request, response) => {
    paths.push(request.url ?? '')
    const { location, status } = answer(request.url ?? '')
    response.writeHead(status, location ? { location } : {}).end()
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  return { origin: `http://127.0.0.1:${port}`, paths, server }
}

let site: Awaited<ReturnType<typeof startSite>>
let signIn: Awaited<ReturnType<typeof startSite>>
let previewUrl = ''
let refused: string[] = []

const config = buildConfig({
  db: databaseAdapter(),
  plugins: [
    gitPages({
      access: ({ action }) => !refused.includes(action),
      pages: [{ slug: 'home', label: 'Home', sections: [{ id: 'hero', type: 'hero' }] }],
      preview: { url: () => previewUrl },
      sections: [{ slug: 'hero', fields: [{ name: 'heading', type: 'text' }], label: 'Hero' }],
    }),
  ],
  secret: 'test-secret',
  telemetry: false,
})

let payload: Payload
let token: string
/** Every address the plugin asked for, also ones no server could receive. */
let asked: string[] = []

const check = async (query = ''): Promise<{ body: unknown; status: number }> => {
  const response = await handleEndpoints({
    config,
    request: new Request(`http://localhost/api/git-pages/pages/home/reachable${query}`, {
      headers: { Authorization: `JWT ${token}` },
    }),
  })
  return { body: await response.json(), status: response.status }
}

beforeAll(async () => {
  signIn = await startSite(() => ({ status: 200 }))
  site = await startSite((path) =>
    path === '/private' ? { location: `${signIn.origin}/sign-in`, status: 302 } : { status: 200 },
  )
  payload = await getPayload({ config })
  await ensureDevUser(payload)
  const login = await payload.login({ collection: 'users', data: devUser })
  token = login.token ?? ''
  const runtime = getRuntime(payload.config)
  const send = runtime.fetch
  runtime.fetch = (input, init) => {
    asked.push(input instanceof Request ? input.url : String(input))
    return send(input, init)
  }
})

beforeEach(() => {
  asked = []
  refused = []
  site.paths.length = 0
  signIn.paths.length = 0
})

afterAll(async () => {
  site.server.close()
  signIn.server.close()
  await payload.destroy()
})

test('the reachable endpoint needs read access and asks only the preview.url address', async () => {
  previewUrl = `${site.origin}/home`
  const clientUrl = encodeURIComponent(`${signIn.origin}/from-the-client`)
  expect(await check(`?url=${clientUrl}`)).toEqual({ body: { reachable: true }, status: 200 })
  expect(asked).toEqual([`${site.origin}/home`])
  expect(site.paths).toEqual(['/home'])

  asked = []
  previewUrl = '/home'
  expect(await check()).toEqual({ body: { reachable: false }, status: 200 })
  expect(asked).toEqual([])

  previewUrl = `${site.origin}/private`
  expect(await check()).toEqual({ body: { reachable: false }, status: 200 })
  expect(signIn.paths).toEqual([])

  asked = []
  refused = ['read']
  previewUrl = `${site.origin}/home`
  expect((await check()).status).toBe(403)
  expect(asked).toEqual([])
})
