import type { ResolvedOptions } from '../options.js'
import { createGitHubStorage } from './github.js'
import { createLocalStorage } from './local.js'
import type { StoragePort } from './port.js'

/**
 * The adapter the options call for; `next dev` always gets local files, so a developer never writes
 * to the live branch. Built once, when the plugin initializes.
 */
export const createStorage = (
  options: Pick<ResolvedOptions, 'github' | 'rootDir'>,
  { fetch }: { fetch?: typeof globalThis.fetch } = {},
): StoragePort =>
  options.github && process.env.NODE_ENV !== 'development'
    ? createGitHubStorage({ ...options.github, fetch })
    : createLocalStorage({ rootDir: options.rootDir })
