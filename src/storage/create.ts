import type { ResolvedOptions } from '../options.js'
import { createGitHubStorage } from './github.js'
import { createLocalStorage } from './local.js'
import type { StoragePort } from './port.js'

/** The adapter the options call for. Built once, when the plugin initializes. */
export const createStorage = (
  options: Pick<ResolvedOptions, 'github' | 'rootDir'>,
  { fetch }: { fetch?: typeof globalThis.fetch } = {},
): StoragePort =>
  options.github
    ? createGitHubStorage({ ...options.github, fetch })
    : createLocalStorage({ rootDir: options.rootDir })
