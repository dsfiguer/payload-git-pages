import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createLayout } from '../src/shared/layout.js'
import { temporaryDirectory } from './helpers/temporaryDirectory.js'

// Copied into the README recipe "Skip builds for drafts and images". Exit 0 skips the build.
const vercelIgnoreCommand =
  "git diff HEAD^ HEAD --quiet -- . ':!content/pages/_drafts' ':!content/globals/_drafts' ':!public/content-media'"
const netlifyIgnoreCommand =
  "git diff --quiet $CACHED_COMMIT_REF $COMMIT_REF -- . ':!content/pages/_drafts' ':!content/globals/_drafts' ':!public/content-media'"

const layout = createLayout({
  contentDir: 'content/pages',
  globalsDir: 'content/globals',
  mediaDir: 'public/content-media',
})

let repo: string

const git = (...args: string[]): string =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()

const commitFile = (relative: string, text: string): void => {
  mkdirSync(path.dirname(path.join(repo, relative)), { recursive: true })
  writeFileSync(path.join(repo, relative), text)
  git('add', '-A')
  git('commit', '-q', '-m', `change ${relative}`)
}

const exitCode = (command: string, env: Record<string, string> = {}): null | number =>
  spawnSync('sh', ['-c', command], { cwd: repo, env: { ...process.env, ...env } }).status

const netlifyExitCode = (): null | number =>
  exitCode(netlifyIgnoreCommand, {
    CACHED_COMMIT_REF: git('rev-parse', 'HEAD^'),
    COMMIT_REF: 'HEAD',
  })

beforeEach(() => {
  repo = mkdtempSync(path.join(temporaryDirectory, 'skip-build-'))
  git('init', '-q')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test')
  commitFile(layout.liveFile({ kind: 'page', slug: 'home' }), '{}\n')
})

afterEach(() => {
  rmSync(repo, { force: true, recursive: true })
})

describe('skip-build commands', () => {
  it.each([
    layout.draftFile({ kind: 'page', slug: 'home' }),
    layout.draftFile({ kind: 'global', slug: 'footer' }),
    layout.mediaFile('photo.webp'),
  ])('skip a commit that only changes %s', (relative) => {
    commitFile(relative, 'draft\n')
    expect(exitCode(vercelIgnoreCommand)).toBe(0)
    expect(netlifyExitCode()).toBe(0)
  })

  it('build a publish commit', () => {
    commitFile(layout.liveFile({ kind: 'page', slug: 'home' }), '{"title":"New"}\n')
    expect(exitCode(vercelIgnoreCommand)).toBe(1)
    expect(netlifyExitCode()).toBe(1)
  })
})
