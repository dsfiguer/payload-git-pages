import { SEO_MARKER } from '../shared/constants.js'
import {
  type FocusTarget,
  type FromPreview,
  isToPreview,
  PREVIEW_CONNECTED,
  PREVIEW_FOCUS,
  PREVIEW_NAVIGATION_BLOCKED,
  PREVIEW_READY,
  type PreviewTarget,
  type SiteReport,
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

/**
 * The origin a list entry names, so "https://admin.test/" matches that admin; null for an entry
 * without one. Opaque origins all read "null", so they name no origin either.
 */
const originOf = (entry: string): null | string => {
  try {
    const { origin } = new URL(entry)
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

/** Clicks and targets that open elsewhere or download, so the frame stays where it is. */
const staysInFrame = (event: MouseEvent, link: Element): boolean =>
  event.ctrlKey ||
  event.metaKey ||
  event.shiftKey ||
  link.getAttribute('target')?.toLowerCase() === '_blank' ||
  link.hasAttribute('download')

/** This window's side of its connection to the editor that framed it. */
export type PreviewEditor = {
  disconnect: () => void
  post: (message: FromPreview) => void
}

/**
 * Wires this window to the editor that framed it and hands on the editor's unsaved content. Once
 * the editor has answered, clicks on `[data-section]` elements become "open this section"
 * requests, and link clicks and form submissions that would leave this page are stopped and
 * reported, so the preview stays on the page. Returns the connection, or undefined when it stayed
 * inert (not framed, no referrer, or an origin that is not allowed).
 */
export const connectPreview = (
  onContent: (message: ToPreview) => void,
  allowedOrigins: readonly string[] = [window.location.origin],
): PreviewEditor | undefined => {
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
  if (!allowedOrigins.some((entry) => originOf(entry) === editorOrigin)) {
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
    if (sectionId && editorAnswered) {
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
  const disconnect = (): void => {
    window.removeEventListener('message', onMessage)
    document.removeEventListener('click', onClick, true)
    window.removeEventListener('submit', onSubmit)
  }
  return { disconnect, post }
}

type Listener = (message: ToPreview) => void

const listeners = new Map<Listener, readonly string[]>()
// The newest content message per page or global, replayed to a listener that joins late.
const latest = new Map<string, ToPreview>()
let connection:
  | { editor: PreviewEditor | undefined; origins: readonly string[]; stopWatching: () => void }
  | undefined

const documentKey = ({ kind, slug }: PreviewTarget): string => `${kind}:${slug}`

// What this page says it can show, per page or global: one entry per part that said so.
const reports = new Map<string, Set<SiteReport>>()

const hasSeoMarker = (): boolean => document.querySelector(`meta[name="${SEO_MARKER}"]`) !== null

/** Calls `onFound` if the SEO marker arrives later, as streamed metadata does. Returns a stop. */
const watchForSeoMarker = (onFound: () => void): (() => void) => {
  if (hasSeoMarker()) {
    return () => {}
  }
  const observer = new MutationObserver(() => {
    if (hasSeoMarker()) {
      observer.disconnect()
      onFound()
    }
  })
  observer.observe(document, { childList: true, subtree: true })
  return () => observer.disconnect()
}

/** Tells the editor what all parts of this page together show of one page or global. */
const postReport = (target: PreviewTarget, registered: ReadonlySet<SiteReport>): void => {
  const parts = [...registered]
  connection?.editor?.post({
    // A part that does not follow the order would leave its sections where they are.
    reorder: parts.length > 0 && parts.every((report) => report.reorder === true),
    sectionIds: [...new Set(parts.flatMap((report) => report.sectionIds))],
    ...(target.kind === 'page' && {
      seo: hasSeoMarker() || parts.some((report) => report.seo === true),
    }),
    target,
    type: PREVIEW_CONNECTED,
  })
}

const postAllReports = (): void => {
  for (const registered of reports.values()) {
    const [first] = registered
    if (first) {
      postReport(first.target, registered)
    }
  }
}

/**
 * Records that this page shows the report's sections, and tells the editor now and after every
 * reconnection. Returns a function that forgets the report.
 */
export const reportSections = (report: SiteReport): (() => void) => {
  const key = documentKey(report.target)
  const registered = reports.get(key) ?? new Set<SiteReport>()
  reports.set(key, registered.add(report))
  postReport(report.target, registered)
  return () => {
    registered.delete(report)
    if (registered.size === 0) {
      reports.delete(key)
    }
    // Later, so an effect that runs again does not first report its sections as gone.
    queueMicrotask(() => postReport(report.target, reports.get(key) ?? new Set()))
  }
}

const connectAll = (origins: readonly string[]): void => {
  let editorAnswered = false
  const editor = connectPreview((message) => {
    // The editor may not have been listening yet when the reports were posted; its first
    // content message shows that it is now.
    if (!editorAnswered) {
      editorAnswered = true
      postAllReports()
    }
    latest.set(documentKey(message.target), message)
    for (const each of listeners.keys()) {
      each(message)
    }
  }, origins)
  const stopWatching = editor ? watchForSeoMarker(postAllReports) : () => {}
  connection = { editor, origins, stopWatching }
  postAllReports()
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
  connection?.editor?.disconnect()
  connection?.stopWatching()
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
