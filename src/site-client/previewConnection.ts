import {
  type FocusTarget,
  type FromPreview,
  isToPreview,
  PREVIEW_FOCUS,
  PREVIEW_NAVIGATION_BLOCKED,
  PREVIEW_READY,
  type ToPreview,
} from '../shared/previewProtocol.js'

/** The absolute URL of `target` as seen from this page, or null when it cannot be parsed. */
const resolveUrl = (target: null | string): null | URL => {
  try {
    return new URL(target ?? '', document.baseURI)
  } catch {
    return null
  }
}

/**
 * Whether going to `url` moves this frame: another origin, path or query, or this very address
 * without a `#hash` (which reloads it). Only a link with a `#hash` on this address stays.
 */
const leavesPage = (url: null | URL): boolean => {
  if (!url) {
    return true
  }
  const here = window.location
  const sameDocument =
    url.origin === here.origin && url.pathname === here.pathname && url.search === here.search
  return !(sameDocument && url.href.includes('#'))
}

/** Clicks and targets that open elsewhere or download, so the frame stays where it is. */
const staysInFrame = (event: MouseEvent, link: Element): boolean =>
  event.ctrlKey ||
  event.metaKey ||
  event.shiftKey ||
  link.getAttribute('target')?.toLowerCase() === '_blank' ||
  link.hasAttribute('download')

/**
 * Wires this window to the editor that framed it: hands on the editor's unsaved content and turns
 * clicks on `[data-section]` elements into "open this section" requests. Once the editor has
 * answered, link clicks and form submissions that would leave this page are stopped and
 * reported, so the preview stays on the page. Returns a cleanup, or undefined when it stayed
 * inert (not framed, no referrer, or an origin that is not allowed).
 */
export const connectPreview = (
  onContent: (message: ToPreview) => void,
  allowedOrigins: readonly string[] = [window.location.origin],
): (() => void) | undefined => {
  if (window.parent === window) {
    return undefined
  }
  // Trust only the page that framed us; without a referrer we cannot tell who that is.
  let editorOrigin: string
  try {
    editorOrigin = new URL(document.referrer).origin
  } catch {
    return undefined
  }
  if (!allowedOrigins.includes(editorOrigin)) {
    return undefined
  }
  const post = (message: FromPreview): void => window.parent.postMessage(message, editorOrigin)

  let editorAnswered = false
  // Page sections carry no slug of their own; it is the one of the page content the editor sent.
  let pageSlug: null | string = null
  const onMessage = (event: MessageEvent): void => {
    const data: unknown = event.data
    if (event.origin === editorOrigin && event.source === window.parent && isToPreview(data)) {
      editorAnswered = true
      if (data.target.kind === 'page') {
        pageSlug = data.target.slug
      }
      onContent(data)
    }
  }
  const blockNavigation = (event: Event, url: null | URL, href: null | string): void => {
    if (editorAnswered && leavesPage(url)) {
      event.preventDefault()
      post({ href: url?.href ?? href ?? '', type: PREVIEW_NAVIGATION_BLOCKED })
    }
  }
  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null
    const link = target?.closest('a[href]') ?? null
    if (link && staysInFrame(event, link)) {
      return
    }
    const href = link?.getAttribute('href') ?? null
    if (href !== null) {
      blockNavigation(event, resolveUrl(href), href)
    }
    const section = target?.closest('[data-section]')
    const sectionId = section?.getAttribute('data-section')
    if (sectionId) {
      event.preventDefault()
      const globalSlug = section?.getAttribute('data-global')
      const focusTarget: FocusTarget = globalSlug
        ? { kind: 'global', slug: globalSlug }
        : { kind: 'page', slug: pageSlug }
      post({ sectionId, target: focusTarget, type: PREVIEW_FOCUS })
    }
  }
  // Runs after the form's own handlers: one that called preventDefault handled the submit itself.
  const onSubmit = (event: SubmitEvent): void => {
    const form = event.target instanceof HTMLFormElement ? event.target : null
    const submitter = event.submitter
    const method = (
      submitter?.getAttribute('formmethod') ??
      form?.getAttribute('method') ??
      ''
    ).toLowerCase()
    const formTarget = (
      submitter?.getAttribute('formtarget') ??
      form?.getAttribute('target') ??
      ''
    ).toLowerCase()
    if (
      !editorAnswered ||
      event.defaultPrevented ||
      method === 'dialog' ||
      formTarget === '_blank'
    ) {
      return
    }
    const action = submitter?.getAttribute('formaction') ?? form?.getAttribute('action') ?? ''
    event.preventDefault()
    post({ href: resolveUrl(action)?.href ?? action, type: PREVIEW_NAVIGATION_BLOCKED })
  }
  window.addEventListener('message', onMessage)
  // Capture phase, so links inside a section do not navigate first.
  document.addEventListener('click', onClick, true)
  window.addEventListener('submit', onSubmit)
  post({ type: PREVIEW_READY })
  return () => {
    window.removeEventListener('message', onMessage)
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('submit', onSubmit)
  }
}

type Listener = (message: ToPreview) => void

const listeners = new Map<Listener, readonly string[]>()
// The newest content message per page or global, replayed to a listener that joins late.
const latest = new Map<string, ToPreview>()
let connection: { disconnect: (() => void) | undefined; origins: readonly string[] } | undefined

const connectAll = (origins: readonly string[]): void => {
  connection = {
    disconnect: connectPreview((message) => {
      latest.set(`${message.target.kind}:${message.target.slug}`, message)
      for (const each of listeners.keys()) {
        each(message)
      }
    }, origins),
    origins,
  }
}

const sameOrigins = (first: readonly string[], second: readonly string[]): boolean =>
  first.length === second.length && first.every((origin) => second.includes(origin))

/** The origins of all listeners, each once. */
const allOrigins = (): string[] => [...new Set([...listeners.values()].flat())]

/** Connects, or reconnects when the listeners' origins are not the connection's. */
const syncConnection = (): void => {
  const origins = allOrigins()
  if (connection && sameOrigins(connection.origins, origins)) {
    return
  }
  connection?.disconnect?.()
  connection = undefined
  if (origins.length > 0) {
    connectAll(origins)
  }
}

/**
 * Listens for the editor's content messages; every listener on the page shares one connection,
 * so a page with several live parts (a page and its header) posts and blocks once. The
 * connection allows the origins of all listeners; when they change, as a listener joins with
 * another origin or leaves, it reconnects and the editor sends its content again. Returns the
 * unsubscribe.
 */
export const subscribePreview = (
  listener: Listener,
  allowedOrigins: readonly string[] = [window.location.origin],
): (() => void) => {
  const joining = listeners.size > 0
  listeners.set(listener, allowedOrigins)
  syncConnection()
  if (joining) {
    for (const message of latest.values()) {
      listener(message)
    }
  }
  return () => {
    listeners.delete(listener)
    syncConnection()
    if (listeners.size === 0) {
      latest.clear()
    }
  }
}
