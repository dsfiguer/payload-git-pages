/**
 * The live preview client, which runs on the public site, against a fake window and document:
 * Vitest runs in node.
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { FromPreview, ToPreview } from '../src/shared/previewProtocol.js'
import type * as Client from '../src/site-client/previewConnection.js'

const SITE = 'https://site.test'
const ADMIN = 'https://admin.test'

type Handler = (event: unknown) => void
type PostMessage = (message: FromPreview, origin: string) => void
type OnContent = (message: ToPreview) => void

class FakeTarget {
  private handlers = new Map<string, Set<Handler>>()

  addEventListener = (type: string, handler: Handler): void => {
    this.handlers.set(type, (this.handlers.get(type) ?? new Set<Handler>()).add(handler))
  }

  count(type: string): number {
    return this.handlers.get(type)?.size ?? 0
  }

  emit(type: string, event: unknown): void {
    for (const handler of this.handlers.get(type) ?? []) {
      handler(event)
    }
  }

  removeEventListener = (type: string, handler: Handler): void => {
    this.handlers.get(type)?.delete(handler)
  }
}

class FakeElement {
  constructor(
    private tag: string,
    private attributes: Record<string, string> = {},
    private parent: FakeElement | null = null,
  ) {}

  closest(selector: string): FakeElement | null {
    const [, tag, attribute] = /^(\w*)\[([\w-]+)\]$/.exec(selector) ?? []
    const matches = (!tag || tag === this.tag) && this.hasAttribute(attribute ?? '')
    return matches ? this : (this.parent?.closest(selector) ?? null)
  }

  getAttribute(name: string): null | string {
    return this.attributes[name] ?? null
  }

  hasAttribute(name: string): boolean {
    return name in this.attributes
  }
}

class FakeForm extends FakeElement {}

let parent: { postMessage: ReturnType<typeof vi.fn<PostMessage>> }
let page: FakeTarget & { location: URL; parent: unknown }
let doc: FakeTarget & { baseURI: string; querySelector: () => null; referrer: string }
let client: typeof Client

beforeEach(async () => {
  parent = { postMessage: vi.fn<PostMessage>() }
  page = Object.assign(new FakeTarget(), { location: new URL(`${SITE}/about?x=1`), parent })
  doc = Object.assign(new FakeTarget(), {
    baseURI: `${SITE}/about?x=1`,
    querySelector: () => null,
    referrer: `${ADMIN}/admin/pages`,
  })
  vi.stubGlobal('window', page)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('Element', FakeElement)
  vi.stubGlobal('HTMLFormElement', FakeForm)
  vi.stubGlobal(
    'MutationObserver',
    class {
      disconnect() {}
      observe() {}
    },
  )
  // The shared connection is module state.
  vi.resetModules()
  client = await import('../src/site-client/previewConnection.js')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const content = (slug: string, title: string, kind: 'global' | 'page' = 'page'): ToPreview => ({
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- only the title is read here
  content: { sections: { hero: { title } }, ...(kind === 'page' && { seo: {} }) } as never,
  target: { kind, slug },
  type: 'git-pages:content',
})

const receive = (data: unknown, from: { origin?: string; source?: unknown } = {}): void =>
  page.emit('message', { data, origin: ADMIN, source: parent, ...from })

const readyCount = (): number =>
  parent.postMessage.mock.calls.filter(([message]) => message.type === 'git-pages:ready').length

const click = (target: FakeElement, keys: Record<string, boolean> = {}) => {
  const event = { preventDefault: vi.fn<() => void>(), target, ...keys }
  doc.emit('click', event)
  return event
}

const submit = (
  form: Record<string, string>,
  { handled = false, submitter }: { handled?: boolean; submitter?: Record<string, string> } = {},
) => {
  const event = {
    defaultPrevented: handled,
    preventDefault: vi.fn<() => void>(),
    submitter: submitter ? new FakeElement('button', submitter) : null,
    target: new FakeForm('form', form),
  }
  page.emit('submit', event)
  return event
}

const link = (href: string, attributes: Record<string, string> = {}) =>
  new FakeElement('a', { href, ...attributes })

describe('who the preview listens and talks to', () => {
  test('ignores messages from a wrong origin or a wrong source window', () => {
    const onContent = vi.fn<OnContent>()
    client.connectPreview(onContent, [ADMIN])

    receive(content('home', 'evil'), { origin: 'https://evil.test' })
    receive(content('home', 'evil'), { source: { postMessage: vi.fn<PostMessage>() } })
    receive({ type: 'git-pages:content' })

    expect(onContent).not.toHaveBeenCalled()
    // None of them counts as the editor answering either.
    expect(click(link('/other')).preventDefault).not.toHaveBeenCalled()

    receive(content('home', 'real'))
    expect(onContent.mock.calls).toEqual([[content('home', 'real')]])
  })

  test('posts to the framing origin only, never to any origin', () => {
    client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    receive(content('home', 'a'))
    click(link('/other'))

    expect(parent.postMessage.mock.calls.map(([, origin]) => origin)).toEqual([ADMIN, ADMIN])
  })

  test.each([
    ['the framing origin is not allowed', () => [SITE]],
    ['only this site is allowed, by default', () => undefined],
    [
      'there is no referrer',
      () => {
        doc.referrer = ''
        return [ADMIN]
      },
    ],
    [
      'the page is not framed',
      () => {
        page.parent = page
        Object.assign(page, { postMessage: parent.postMessage })
        return [ADMIN]
      },
    ],
  ])('sends nothing and listens to nothing when %s', (_, arrange) => {
    const origins = arrange()

    expect(client.connectPreview(vi.fn<OnContent>(), origins)).toBeUndefined()
    client.subscribePreview(vi.fn<OnContent>(), origins)
    client.reportSections({ sectionIds: ['hero'], target: { kind: 'page', slug: 'home' } })

    expect(parent.postMessage).not.toHaveBeenCalled()
    expect([page.count('message'), page.count('submit'), doc.count('click')]).toEqual([0, 0, 0])
  })
})

describe('how allowed origins are written', () => {
  test.each([
    `${ADMIN}/`,
    `${ADMIN}/admin`,
    'HTTPS://Admin.Test',
    `${ADMIN}:443`,
  ])('allows the origin of the entry %s', (entry) => {
    client.connectPreview(vi.fn<OnContent>(), [entry])

    expect(parent.postMessage.mock.calls).toEqual([[{ type: 'git-pages:ready' }, ADMIN]])
  })

  test('connects the hooks of a site whose entry has a trailing slash', () => {
    const onContent = vi.fn<OnContent>()
    client.subscribePreview(onContent, [`${ADMIN}/`])

    receive(content('home', 'a'))

    expect(onContent.mock.calls).toEqual([[content('home', 'a')]])
  })

  const unusable = ['', '*', 'admin.test', '//admin.test', 'admin.test:443', 'https://']

  test('allows nothing for an entry that names no origin, and does not throw', () => {
    expect(client.connectPreview(vi.fn<OnContent>(), unusable)).toBeUndefined()
    expect(parent.postMessage).not.toHaveBeenCalled()
  })

  test('keeps the usable entries of a list that has unusable ones', () => {
    client.connectPreview(vi.fn<OnContent>(), [...unusable, `${ADMIN}/`])

    expect(readyCount()).toBe(1)
  })

  test('never matches one opaque origin to another', () => {
    doc.referrer = 'data:text/html,editor'

    expect(client.connectPreview(vi.fn<OnContent>(), ['file:///admin', 'null'])).toBeUndefined()
  })
})

describe('the shared connection', () => {
  test('serves several subscribers over one connection and reconnects after the last leaves', () => {
    const first = vi.fn<OnContent>()
    const second = vi.fn<OnContent>()
    const leaveFirst = client.subscribePreview(first, [ADMIN])
    const leaveSecond = client.subscribePreview(second, [ADMIN])

    expect(readyCount()).toBe(1)
    expect([page.count('message'), page.count('submit'), doc.count('click')]).toEqual([1, 1, 1])
    receive(content('home', 'a'))
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(1)

    leaveFirst()
    receive(content('home', 'b'))
    expect(first).toHaveBeenCalledTimes(1)
    expect(second).toHaveBeenCalledTimes(2)

    leaveSecond()
    expect([page.count('message'), page.count('submit'), doc.count('click')]).toEqual([0, 0, 0])

    const third = vi.fn<OnContent>()
    client.subscribePreview(third, [ADMIN])
    expect(readyCount()).toBe(2)
    receive(content('home', 'c'))
    expect(third.mock.calls).toEqual([[content('home', 'c')]])
  })

  test('gives a late subscriber the latest content of each page and global', () => {
    const leaveFirst = client.subscribePreview(vi.fn<OnContent>(), [ADMIN])
    receive(content('home', 'old'))
    receive(content('home', 'new'))
    receive(content('header', 'menu', 'global'))

    const late = vi.fn<OnContent>()
    const leaveLate = client.subscribePreview(late, [ADMIN])
    expect(late.mock.calls).toEqual([
      [content('home', 'new')],
      [content('header', 'menu', 'global')],
    ])

    // Once all have left, what the editor sent is out of date and is not replayed.
    leaveFirst()
    leaveLate()
    client.subscribePreview(vi.fn<OnContent>(), [ADMIN])
    const next = vi.fn<OnContent>()
    client.subscribePreview(next, [ADMIN])
    expect(next).not.toHaveBeenCalled()
  })
})

describe('opening a section from the preview', () => {
  test('takes clicks in a section, only once the editor has answered', () => {
    client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    const button = new FakeElement('button', {}, new FakeElement('div', { 'data-section': 'hero' }))

    expect(click(button).preventDefault).not.toHaveBeenCalled()

    receive(content('home', 'a'))

    expect(click(button).preventDefault).toHaveBeenCalled()
    expect(parent.postMessage).toHaveBeenLastCalledWith(
      { sectionId: 'hero', target: { kind: 'page', slug: 'home' }, type: 'git-pages:focus' },
      ADMIN,
    )
  })
})

describe('leaving the previewed page', () => {
  test('blocks link clicks and reports them, only once the editor has answered', () => {
    const editor = client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    expect(click(link('/other')).preventDefault).not.toHaveBeenCalled()

    receive(content('home', 'a'))
    parent.postMessage.mockClear()
    expect(click(link('/other')).preventDefault).toHaveBeenCalled()
    // A child of the link, another origin, and this very address, which would reload.
    expect(
      click(new FakeElement('span', {}, link('https://elsewhere.test/'))).preventDefault,
    ).toHaveBeenCalled()
    expect(click(link('/about?x=1')).preventDefault).toHaveBeenCalled()
    expect(parent.postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: 'git-pages:navigation-blocked', href: `${SITE}/other` },
      { type: 'git-pages:navigation-blocked', href: 'https://elsewhere.test/' },
      { type: 'git-pages:navigation-blocked', href: `${SITE}/about?x=1` },
    ])

    editor?.disconnect()
    expect(click(link('/other')).preventDefault).not.toHaveBeenCalled()
  })

  test('leaves clicks that keep the frame where it is', () => {
    client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    receive(content('home', 'a'))
    parent.postMessage.mockClear()

    const events = [
      click(link('#team')),
      click(link('/other'), { ctrlKey: true }),
      click(link('/other'), { metaKey: true }),
      click(link('/other'), { shiftKey: true }),
      click(link('/other', { target: '_BLANK' })),
      click(link('/file.pdf', { download: '' })),
      click(new FakeElement('button')),
    ]

    for (const event of events) {
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    expect(parent.postMessage).not.toHaveBeenCalled()
  })

  test('blocks form submits and reports them, only once the editor has answered', () => {
    const editor = client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    expect(submit({ action: '/send' }).preventDefault).not.toHaveBeenCalled()

    receive(content('home', 'a'))
    parent.postMessage.mockClear()
    expect(submit({ action: '/send' }).preventDefault).toHaveBeenCalled()
    expect(
      submit({ action: '/send' }, { submitter: { formaction: '/other' } }).preventDefault,
    ).toHaveBeenCalled()
    expect(parent.postMessage.mock.calls.map(([message]) => message)).toEqual([
      { type: 'git-pages:navigation-blocked', href: `${SITE}/send` },
      { type: 'git-pages:navigation-blocked', href: `${SITE}/other` },
    ])

    editor?.disconnect()
    expect(submit({ action: '/send' }).preventDefault).not.toHaveBeenCalled()
  })

  test('leaves submits that the page handles or that do not move the frame', () => {
    client.connectPreview(vi.fn<OnContent>(), [ADMIN])
    receive(content('home', 'a'))
    parent.postMessage.mockClear()

    const events = [
      submit({ action: '/send' }, { handled: true }),
      submit({ method: 'DIALOG' }),
      submit({ target: '_blank' }),
      submit({ method: 'post' }, { submitter: { formmethod: 'dialog' } }),
      submit({ action: '/send' }, { submitter: { formtarget: '_blank' } }),
    ]

    for (const event of events) {
      expect(event.preventDefault).not.toHaveBeenCalled()
    }
    expect(parent.postMessage).not.toHaveBeenCalled()
  })
})
