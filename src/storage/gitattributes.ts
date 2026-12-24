/** A `.gitattributes` file: the folder it sits in, relative to the repo root ('' for the root), and its text. */
export type AttributesFile = { dir: string; text: string }

const escapeLiteral = (character: string): string =>
  character.replace(/[$()*+.?[\\\]^{|}]/g, '\\$&')

/** A bracket expression from `start` (the `[`), as a regex class and the index after it; null when unclosed. */
const bracketClass = (pattern: string, start: number): null | { end: number; source: string } => {
  let index = start + 1
  const negated = pattern[index] === '!' || pattern[index] === '^'
  if (negated) {
    index++
  }
  const contentStart = index
  // A `]` right after the opening is a member, not the end.
  if (pattern[index] === ']') {
    index++
  }
  while (index < pattern.length && pattern[index] !== ']') {
    index++
  }
  if (index >= pattern.length) {
    return null
  }
  const members = pattern
    .slice(contentStart, index)
    .replace(/\\/g, '\\\\')
    .replace(/\]/g, '\\]')
    .replace(/\^/g, '\\^')
  return { end: index + 1, source: negated ? `[^/${members}]` : `[${members}]` }
}

/** The regex source for a gitattributes glob: `*` and `?` stop at `/`, `**` spans folders. */
const globSource = (pattern: string): string => {
  let source = ''
  let index = 0
  while (index < pattern.length) {
    const character = pattern[index] ?? ''
    if (character === '*') {
      if (pattern[index + 1] === '*') {
        const atStart = index === 0 || pattern[index - 1] === '/'
        const end = index + 2
        if (atStart && end >= pattern.length) {
          source += '.*'
          index = end
          continue
        }
        if (atStart && pattern[end] === '/') {
          source += '(?:.*/)?'
          index = end + 1
          continue
        }
        let stars = index
        while (pattern[stars] === '*') {
          stars++
        }
        source += '[^/]*'
        index = stars
        continue
      }
      source += '[^/]*'
      index++
    } else if (character === '?') {
      source += '[^/]'
      index++
    } else if (character === '[') {
      const bracket = bracketClass(pattern, index)
      if (bracket) {
        source += bracket.source
        index = bracket.end
      } else {
        source += '\\['
        index++
      }
    } else if (character === '\\' && index + 1 < pattern.length) {
      source += escapeLiteral(pattern[index + 1] ?? '')
      index += 2
    } else {
      source += escapeLiteral(character)
      index++
    }
  }
  return source
}

/** True when `pattern` (as written in a `.gitattributes` file) matches `relative`, a path below that file's folder. */
const patternMatches = (pattern: string, relative: string): boolean => {
  // Unlike .gitignore, git matches nothing for a pattern with a trailing slash.
  if (pattern.endsWith('/')) {
    return false
  }
  const anchored = pattern.includes('/')
  const subject = anchored ? relative : (relative.split('/').pop() ?? relative)
  const glob = anchored && pattern.startsWith('/') ? pattern.slice(1) : pattern
  try {
    return new RegExp(`^${globSource(glob)}$`).test(subject)
  } catch {
    // A bracket range in the wrong order, such as `[z-a]`, matches nothing in git.
    return false
  }
}

/** The pattern at the start of a line and the rest of it; null for a blank line, a comment or a macro. */
const splitLine = (rawLine: string): null | { attributes: string; pattern: string } => {
  const line = rawLine.trim()
  if (line === '' || line.startsWith('#') || line.startsWith('[attr]')) {
    return null
  }
  if (line.startsWith('"')) {
    let pattern = ''
    let index = 1
    while (index < line.length && line[index] !== '"') {
      if (line[index] === '\\' && index + 1 < line.length) {
        index++
      }
      pattern += line[index]
      index++
    }
    return { attributes: line.slice(index + 1), pattern }
  }
  const [pattern = '', ...rest] = line.split(/[\t ]+/)
  return { attributes: rest.join(' '), pattern }
}

/** The macros the root file defines with `[attr]name attributes`; a later definition of a name replaces an earlier one. */
const macrosOf = (files: readonly AttributesFile[]): Map<string, string> => {
  const macros = new Map<string, string>()
  for (const { dir, text } of files) {
    if (dir !== '') {
      continue
    }
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (line.startsWith('[attr]')) {
        const [name = '', ...rest] = line
          .slice('[attr]'.length)
          .trim()
          .split(/[\t ]+/)
        if (name !== '') {
          macros.set(name, rest.join(' '))
        }
      }
    }
  }
  return macros
}

/** `attributes` with every set macro replaced by the attributes it stands for; one that refers to itself is left as it is. */
const expandMacros = (
  attributes: string,
  macros: ReadonlyMap<string, string>,
  expanding: readonly string[] = [],
): string =>
  attributes
    .split(/[\t ]+/)
    .map((attribute) => {
      const definition = macros.get(attribute)
      return definition === undefined || expanding.includes(attribute)
        ? attribute
        : expandMacros(definition, macros, [...expanding, attribute])
    })
    .join(' ')

/**
 * What a `filter` attribute in `attributes` sets: its value, `true` for a bare `filter`, `null` for
 * `-filter` or `!filter`, or `undefined` when the line does not mention it.
 */
const filterOf = (attributes: string): null | string | true | undefined => {
  let result: null | string | true | undefined
  for (const attribute of attributes.split(/[\t ]+/)) {
    if (attribute === 'filter') {
      result = true
    } else if (attribute === '-filter' || attribute === '!filter') {
      result = null
    } else if (attribute.startsWith('filter=')) {
      result = attribute.slice('filter='.length)
    }
  }
  return result
}

/**
 * True when the repo's `.gitattributes` files give `repoPath` the attribute `filter=lfs`. `files`
 * are the ones in the repo root and in every folder above the path. Files are applied from the
 * root down and lines top to bottom, so the last rule that mentions `filter` wins; `-filter` and
 * `!filter` undo an earlier rule. Macros defined in the root file are expanded.
 */
export const isLfsTracked = (repoPath: string, files: readonly AttributesFile[]): boolean => {
  let filter: null | string | true | undefined
  const macros = macrosOf(files)
  // A copy made by `slice`, so sorting changes nothing shared.
  // oxlint-disable-next-line unicorn/no-array-sort
  const ordered = files.slice().sort((first, second) => first.dir.length - second.dir.length)
  for (const { dir, text } of ordered) {
    const prefix = dir === '' ? '' : `${dir}/`
    if (!repoPath.startsWith(prefix)) {
      continue
    }
    const relative = repoPath.slice(prefix.length)
    for (const rawLine of text.split(/\r?\n/)) {
      const line = splitLine(rawLine)
      if (!line || !patternMatches(line.pattern, relative)) {
        continue
      }
      const set = filterOf(expandMacros(line.attributes, macros))
      if (set !== undefined) {
        filter = set
      }
    }
  }
  return filter === 'lfs'
}
