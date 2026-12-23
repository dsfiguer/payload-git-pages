import type { Config, Payload } from 'payload'

import type { ResolvedOptions } from './options.js'
import { createFieldEngine, type FieldEngine } from './payload/fieldEngine.js'
import { isObject } from './shared/objects.js'
import { createStorage } from './storage/create.js'
import type { StoragePort } from './storage/port.js'

/**
 * What the commands, endpoints and server views run on. Built once when the plugin function runs
 * and kept on `config.custom.gitPages`. `custom` never reaches the client config, so the GitHub
 * token stays on the server.
 */
export type Runtime = {
  clock: () => Date
  /** The field engine of `payload`, built on first use and then reused. */
  engineFor: (payload: Payload) => FieldEngine
  /** What the server asks the site with, when it checks that a preview URL answers. */
  fetch: typeof globalThis.fetch
  options: ResolvedOptions
  storage: StoragePort
}

export type RuntimeOverrides = {
  clock?: () => Date
  /** Replaces the global `fetch` for GitHub requests and the preview URL check, for tests. */
  fetch?: typeof globalThis.fetch
}

export const createRuntime = (
  options: ResolvedOptions,
  overrides: RuntimeOverrides = {},
): Runtime => {
  const engines = new WeakMap<Payload, FieldEngine>()
  return {
    clock: overrides.clock ?? (() => new Date()),
    engineFor: (payload) => {
      let engine = engines.get(payload)
      if (!engine) {
        engine = createFieldEngine(payload, options)
        engines.set(payload, engine)
      }
      return engine
    },
    fetch: overrides.fetch ?? ((input, init) => globalThis.fetch(input, init)),
    options,
    storage: createStorage(options, { fetch: overrides.fetch }),
  }
}

const isRuntime = (value: unknown): value is Runtime =>
  isObject(value) && typeof value.engineFor === 'function' && isObject(value.options)

/** The runtime the plugin stored on a config, or on `payload.config`. */
export const getRuntime = (config: Pick<Config, 'custom'>): Runtime => {
  const runtime: unknown = config.custom?.gitPages
  if (!isRuntime(runtime)) {
    throw new Error('[@dsfiguer/payload-git-pages] The plugin is not in this Payload config.')
  }
  return runtime
}
