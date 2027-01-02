import { TOKEN_PATTERN } from '../shared/constants.js'
import { kindOf } from '../shared/objects.js'
import {
  describe,
  expectObject,
  optionError,
  rejectUnknownKeys,
  relativePath,
  validKeys,
} from './checks.js'
import { defaults } from './defaults.js'
import type { GitHubOptions, ResolvedGitHubOptions } from './types.js'

/** The rules of `git check-ref-format` that matter for a branch name, plus no `refs/` prefix. */
const isValidBranchName = (name: string): boolean =>
  name !== '' &&
  name !== '@' &&
  !name.startsWith('refs/') &&
  !name.startsWith('/') &&
  !name.endsWith('/') &&
  !name.endsWith('.') &&
  !name.includes('//') &&
  !name.includes('..') &&
  !name.includes('@{') &&
  // oxlint-disable-next-line no-control-regex
  !/[\x00-\x20\x7f~^:?*[\\]/.test(name) &&
  name.split('/').every((part) => !part.startsWith('.') && !part.endsWith('.lock'))

/** The API base without trailing slashes: an `https://` URL, or `http://` on localhost. */
const resolveApiUrl = (apiUrl: unknown): string => {
  const fix = 'Pass the API base, such as https://github.example.com/api/v3.'
  if (typeof apiUrl !== 'string') {
    throw optionError('github.apiUrl', `expected an https URL, received ${kindOf(apiUrl)}`, fix)
  }
  let parsed: null | URL = null
  try {
    parsed = new URL(apiUrl)
  } catch {
    // Not a URL; refused below.
  }
  const allowed =
    parsed !== null &&
    (parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && parsed.hostname === 'localhost')) &&
    parsed.username === '' &&
    parsed.password === '' &&
    parsed.search === '' &&
    parsed.hash === ''
  if (!allowed) {
    // The value may carry user:password, so it is never printed as given.
    const received = parsed?.host
      ? JSON.stringify(`${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`)
      : 'a string that is not a URL'
    throw optionError('github.apiUrl', `expected an https URL, received ${received}`, fix)
  }
  return apiUrl.replace(/\/+$/, '')
}

export const resolveGitHub = (github: GitHubOptions | undefined): null | ResolvedGitHubOptions => {
  if (github === undefined) {
    return null
  }
  rejectUnknownKeys(
    'github',
    expectObject('github', github, 'Pass { repo, token }.'),
    validKeys.github,
  )
  const {
    apiUrl = defaults.apiUrl,
    author,
    branch = defaults.branch,
    dir = '',
    repo,
    skipCi = defaults.skipCi,
    token: givenToken,
  } = github
  if (author !== undefined && typeof author !== 'function') {
    throw optionError(
      'github.author',
      `expected a function, received ${kindOf(author)}`,
      'Pass ({ user }) => ({ name, email }), or () => null to commit as the token owner.',
    )
  }
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw optionError(
      'github.repo',
      typeof repo === 'string'
        ? `"${repo}" is not owner/name`
        : `expected owner/name, received ${kindOf(repo)}`,
      "Example: 'acme/site'.",
    )
  }
  // `next dev` saves local files, and the payload CLI (migrate, generate:types) sets no NODE_ENV and
  // saves nothing. Neither needs the token.
  const needsToken = Boolean(process.env.NODE_ENV) && process.env.NODE_ENV !== 'development'
  const tokenFix = 'Pass a token with Contents read and write on the repo.'
  // An environment variable that is not set gives undefined or ''. The site still starts: the admin
  // is view-only until there is a token.
  const token = givenToken ?? ''
  if (needsToken && typeof token !== 'function') {
    if (typeof token !== 'string') {
      throw optionError(
        'github.token',
        `expected a string or a function, received ${kindOf(token)}`,
        tokenFix,
      )
    }
    if (token.trim() !== '' && !TOKEN_PATTERN.test(token)) {
      throw optionError(
        'github.token',
        'the token has spaces, line breaks or other characters a token never has',
        tokenFix,
      )
    }
  }
  if (typeof branch !== 'string' || !isValidBranchName(branch)) {
    throw optionError(
      'github.branch',
      `${describe(branch)} is not a valid branch name`,
      "Pass a branch such as 'main', without a refs/ prefix.",
    )
  }
  if (typeof skipCi !== 'boolean') {
    throw optionError(
      'github.skipCi',
      `expected a boolean, received ${kindOf(skipCi)}`,
      'Pass true or false.',
    )
  }
  return {
    apiUrl: resolveApiUrl(apiUrl),
    author: author ?? null,
    branch,
    dir: relativePath('github.dir', dir, true),
    repo,
    skipCi,
    token,
  }
}
