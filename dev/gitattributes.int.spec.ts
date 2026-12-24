import { expect, test } from 'vitest'

import { type AttributesFile, isLfsTracked } from '../src/storage/gitattributes.js'

const root = (text: string): AttributesFile[] => [{ dir: '', text }]

test.each([
  ['a basename pattern matches at any depth', '*.webp filter=lfs', 'public/img/a.webp', true],
  ['a basename pattern ignores other extensions', '*.webp filter=lfs', 'public/img/a.png', false],
  [
    'a pattern with a slash is anchored to the file',
    'img/*.webp filter=lfs',
    'public/img/a.webp',
    false,
  ],
  [
    'a pattern with a slash matches from the folder',
    'public/*.webp filter=lfs',
    'public/a.webp',
    true,
  ],
  ['a * does not cross a slash', 'public/*.webp filter=lfs', 'public/img/a.webp', false],
  ['a leading slash anchors at the file’s folder', '/a.webp filter=lfs', 'a.webp', true],
  ['a leading slash does not match deeper', '/a.webp filter=lfs', 'public/a.webp', false],
  ['** matches folders between', 'public/**/a.webp filter=lfs', 'public/x/y/a.webp', true],
  ['** matches no folders between', 'public/**/a.webp filter=lfs', 'public/a.webp', true],
  ['a trailing /** matches everything below', 'public/** filter=lfs', 'public/x/a.png', true],
  ['a leading **/ matches at any depth', '**/a.webp filter=lfs', 'x/y/a.webp', true],
  ['a ? matches one character', 'a?.webp filter=lfs', 'ab.webp', true],
  ['a ? does not match two', 'a?.webp filter=lfs', 'abc.webp', false],
  ['a bracket class matches a member', '[ab].webp filter=lfs', 'b.webp', true],
  ['a bracket range in the wrong order matches nothing', '[z-a].webp filter=lfs', 'b.webp', false],
  ['a trailing slash pattern matches nothing', 'public/ filter=lfs', 'public/a.webp', false],
  ['a comment is ignored', '# *.webp filter=lfs', 'a.webp', false],
  ['another filter is not LFS', '*.webp filter=other', 'a.webp', false],
  ['other attributes are not LFS', '*.webp text eol=lf', 'a.webp', false],
  ['the last rule wins', '*.webp filter=lfs\n*.webp filter=other', 'a.webp', false],
  ['a later rule can turn it back on', '*.webp filter=other\n*.webp filter=lfs', 'a.webp', true],
  ['-filter unsets an earlier rule', '*.webp filter=lfs\n*.webp -filter', 'a.webp', false],
  ['!filter unsets an earlier rule', '*.webp filter=lfs\n*.webp !filter', 'a.webp', false],
  [
    'the documented media exclusion unsets LFS for the media folder',
    '*.webp filter=lfs diff=lfs merge=lfs -text\npublic/content-media/** -filter',
    'public/content-media/hero.webp',
    false,
  ],
  [
    'a line that does not mention filter keeps it',
    '*.webp filter=lfs\n*.webp -text',
    'a.webp',
    true,
  ],
  ['CRLF line endings work', '*.webp filter=lfs\r\n*.png text\r\n', 'a.webp', true],
  [
    'a macro that sets filter=lfs',
    '[attr]lfs filter=lfs diff=lfs merge=lfs -text\n*.webp lfs',
    'a.webp',
    true,
  ],
  [
    'a macro that is unset by a later -filter',
    '[attr]lfs filter=lfs\n*.webp lfs\n*.webp -filter',
    'a.webp',
    false,
  ],
])('%s', (_, text, repoPath, expected) => {
  expect(isLfsTracked(repoPath, root(text))).toBe(expected)
})

test('a nested file matches relative to its own folder', () => {
  const files: AttributesFile[] = [{ dir: 'site/public', text: '/img/*.webp filter=lfs' }]

  expect(isLfsTracked('site/public/img/a.webp', files)).toBe(true)
  expect(isLfsTracked('site/public/other/img/a.webp', files)).toBe(false)
  expect(isLfsTracked('site/img/a.webp', files)).toBe(false)
})

test('a nested file overrides the root file for paths below it', () => {
  const files: AttributesFile[] = [
    { dir: '', text: '*.webp filter=lfs' },
    { dir: 'site', text: '*.webp -filter' },
  ]

  expect(isLfsTracked('site/a.webp', files)).toBe(false)
  expect(isLfsTracked('other/a.webp', files)).toBe(true)
})

test('a nested file wins whatever the order it is given in', () => {
  const files: AttributesFile[] = [
    { dir: 'site', text: '*.webp -filter' },
    { dir: '', text: '*.webp filter=lfs' },
  ]

  expect(isLfsTracked('site/a.webp', files)).toBe(false)
})

test('a macro from the root file applies in a nested file', () => {
  const files: AttributesFile[] = [
    { dir: '', text: '[attr]lfs filter=lfs' },
    { dir: 'site', text: '*.webp lfs' },
  ]

  expect(isLfsTracked('site/a.webp', files)).toBe(true)
})

test('the github.dir prefix is part of the path the rules see', () => {
  const rootRules = root('site/public/*.webp filter=lfs')

  expect(isLfsTracked('site/public/a.webp', rootRules)).toBe(true)
  expect(isLfsTracked('public/a.webp', rootRules)).toBe(false)
})
