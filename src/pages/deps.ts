import type { Payload, PayloadRequest } from 'payload'

import type { ResolvedOptions } from '../options.js'
import type { FieldEngine, RequestContext } from '../payload/fieldEngine.js'
import type { Runtime } from '../runtime.js'
import { createLayout, type Layout } from '../shared/layout.js'
import { asObject } from '../shared/objects.js'
import { pageTheme, type ResolvedTheme } from '../shared/theme.js'
import type { StoragePort } from '../storage/port.js'
import type { Author, Localization, PageDefinition } from '../types.js'

/** `payload.config.sharp`, the image library the host passed to Payload. */
export type SharpDependency = NonNullable<Payload['config']['sharp']>

/** What the page services run on; every service takes it as its first argument. */
export type PageDeps = {
  clock: () => Date
  engine: FieldEngine
  layout: Layout
  localization: Localization
  options: ResolvedOptions
  /** The request's language and user, for Payload's validation messages and field hooks; none for the scheduler. */
  request: RequestContext | undefined
  sharp: SharpDependency | null
  storage: StoragePort
}

/** The page's light/dark setting under the plugin options; null when it has none. */
export const themeOf = (deps: Pick<PageDeps, 'options'>, page: PageDefinition): ResolvedTheme =>
  pageTheme(page, deps.options.theme)

export const createPageDeps = (
  runtime: Runtime,
  payload: Payload,
  req?: Pick<PayloadRequest, 'i18n' | 'user'>,
): PageDeps => ({
  clock: runtime.clock,
  engine: runtime.engineFor(payload),
  layout: createLayout({
    contentDir: runtime.options.contentDir,
    mediaDir: runtime.options.media.dir,
  }),
  localization: payload.config.localization,
  options: runtime.options,
  request: req ? { i18n: req.i18n, user: req.user } : undefined,
  sharp: payload.config.sharp ?? null,
  storage: runtime.storage,
})

/** Who performs an action: `name` goes into the draft file, `author` into the commit. */
export type Actor = { author: Author | undefined; name: string }

/** The user's name, else the local part of their email, else ''; the author needs an email. */
export const actorOf = (user: unknown): Actor => {
  const { email, name } = asObject(user)
  const address = typeof email === 'string' && email !== '' ? email : null
  const displayName =
    typeof name === 'string' && name.trim() !== '' ? name : (address?.split('@')[0] ?? '')
  return {
    author: address ? { email: address, name: displayName } : undefined,
    name: displayName,
  }
}
