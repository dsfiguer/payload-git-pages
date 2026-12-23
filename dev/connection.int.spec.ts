/** The admin's decisions about the site's side of the preview, without a browser. */

import { expect, onTestFinished, test, vi } from 'vitest'

import {
  initialConnection,
  nextConnection,
  probeSite,
  type SiteConnection,
} from '../src/admin/siteConnection.js'

// The admin's UI package imports CSS, which Node cannot load; the decisions do not use it.
vi.mock('@payloadcms/ui', () => ({}))

const adminUrl = 'https://site.example/admin/site-pages/home'

/** The state after a loaded page stayed silent and its preview URL answered like this. */
const afterProbe = async (status: number, answeredBy: string): Promise<SiteConnection> => {
  vi.stubGlobal('fetch', () => Promise.resolve({ body: null, status, url: answeredBy }))
  onTestFinished(() => {
    vi.unstubAllGlobals()
  })
  const reachable = await probeSite({
    adminUrl,
    previewUrl: '/about-us',
    serverProbeUrl: '/api/git-pages/pages/about-us/reachable',
  })
  return nextConnection(initialConnection('/about-us'), { reachable, type: 'probed' })
}

test('a login redirect counts as unreachable, a 404 as not connected', async () => {
  expect(await afterProbe(200, 'https://login.example/sign-in')).toEqual({ status: 'unreachable' })
  expect(await afterProbe(404, 'https://site.example/about-us')).toEqual({
    cause: 'no-report',
    status: 'not-connected',
  })
})

test('a late report connects a page from any state', () => {
  const states: SiteConnection[] = [
    { status: 'checking' },
    { cause: 'no-report', status: 'not-connected' },
    { cause: 'no-preview', status: 'not-connected' },
    { status: 'unreachable' },
    { reorder: false, sectionIds: ['intro'], seo: false, status: 'connected' },
  ]

  for (const state of states) {
    expect(nextConnection(state, { sectionIds: ['intro', 'note'], type: 'reported' })).toEqual({
      reorder: false,
      sectionIds: ['intro', 'note'],
      seo: false,
      status: 'connected',
    })
  }
})
