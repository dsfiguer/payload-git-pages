import { findFieldRuleViolation } from '../fieldRules.js'
import { dataFields } from '../shared/fields.js'
import { interfaceNameOf } from '../shared/interfaceName.js'
import { kindOf } from '../shared/objects.js'
import type { PageDefinition, SectionDefinition } from '../types.js'
import {
  describe,
  expectArray,
  expectNonEmptyString,
  expectObject,
  expectSlug,
  optionError,
  rejectUnknownKeys,
  validKeys,
} from './checks.js'
import type { GitPagesOptions, ResolvedGlobal } from './types.js'

export const resolveSections = (sections: GitPagesOptions['sections']): SectionDefinition[] => {
  expectArray('sections', sections, 'Define at least one section type.')
  if (sections.length === 0) {
    throw optionError('sections', 'expected a non-empty array', 'Define at least one section type.')
  }
  const slugs: string[] = []
  const slugByInterfaceName = new Map<string, string>()
  sections.forEach((section, index) => {
    const at = `sections[${index}]`
    rejectUnknownKeys(
      at,
      expectObject(at, section, 'Pass { slug, label, fields }.'),
      validKeys.section,
    )
    const slug = expectSlug(`${at}.slug`, section.slug)
    if (slugs.includes(slug)) {
      throw optionError(
        `${at}.slug`,
        `"${slug}" is used twice`,
        'Give each section type its own slug.',
      )
    }
    slugs.push(slug)
    const where = `sections.${slug}`
    expectNonEmptyString(`${where}.label`, section.label, 'Name the section type for editors.')
    expectArray(`${where}.fields`, section.fields, 'Pass an array of Payload fields.')
    const violation = findFieldRuleViolation(section.fields)
    if (violation) {
      throw optionError(`${where}.fields.${violation.path}`, violation.problem, violation.fix)
    }
    if (section.interfaceName !== undefined) {
      expectNonEmptyString(
        `${where}.interfaceName`,
        section.interfaceName,
        'Pass the name of the generated TypeScript interface.',
      )
    }
    const interfaceName = interfaceNameOf(section)
    const sameNameSlug = slugByInterfaceName.get(interfaceName)
    if (sameNameSlug !== undefined) {
      throw optionError(
        `${where}.interfaceName`,
        `"${interfaceName}" is also the interface name of section type "${sameNameSlug}"`,
        'Set a different interfaceName on one of them.',
      )
    }
    slugByInterfaceName.set(interfaceName, slug)
    if (section.summaryField !== undefined) {
      const names = dataFields(section.fields).map(({ name }) => name)
      if (!names.includes(section.summaryField)) {
        throw optionError(
          `${where}.summaryField`,
          `no top-level field ${describe(section.summaryField)}`,
          `Use one of: ${names.join(', ')}.`,
        )
      }
    }
  })
  return sections
}

/**
 * A section id is a path segment in Payload's form state. One that reads as a number (`2024`, `1e3`)
 * would be taken for a row index there, and every section's values would be lost.
 */
const expectSectionId = (where: string, value: unknown): string => {
  const id = expectSlug(where, value)
  if (!Number.isNaN(Number(id))) {
    throw optionError(
      where,
      `"${id}" reads as a number, which Payload's forms take for a row of a list`,
      `Add a word, such as "section-${id}".`,
    )
  }
  return id
}

const resolveSectionReferences = (
  where: string,
  references: readonly { id: string; type: string }[],
  sectionSlugs: readonly string[],
  owner: 'global' | 'page',
): void => {
  expectArray(`${where}.sections`, references, 'Pass an array of { id, type }.')
  const ids: string[] = []
  references.forEach((reference, referenceIndex) => {
    const referenceAt = `${where}.sections[${referenceIndex}]`
    rejectUnknownKeys(
      referenceAt,
      expectObject(referenceAt, reference, 'Pass { id, type }.'),
      validKeys.sectionReference,
    )
    const id = expectSectionId(`${referenceAt}.id`, reference.id)
    if (ids.includes(id)) {
      throw optionError(
        `${where}.sections`,
        `section id "${id}" is used twice`,
        `Give each section ${owner === 'page' ? 'on a page' : 'in a global'} its own id.`,
      )
    }
    ids.push(id)
    if (!sectionSlugs.includes(reference.type)) {
      throw optionError(
        `${where}.sections.${id}.type`,
        `no section type ${describe(reference.type)}`,
        `Use one of: ${sectionSlugs.join(', ')}.`,
      )
    }
  })
}

const expectReorder = (where: string, reorder: unknown): void => {
  if (reorder !== undefined && typeof reorder !== 'boolean') {
    throw optionError(
      `${where}.reorder`,
      `expected a boolean, received ${kindOf(reorder)}`,
      'Pass false to keep the order of sections, or leave it out.',
    )
  }
}

export const resolvePages = (
  pages: GitPagesOptions['pages'],
  sectionSlugs: readonly string[],
): PageDefinition[] => {
  expectArray('pages', pages, 'Define at least one page.')
  if (pages.length === 0) {
    throw optionError('pages', 'expected a non-empty array', 'Define at least one page.')
  }
  const slugs: string[] = []
  pages.forEach((page, index) => {
    const at = `pages[${index}]`
    rejectUnknownKeys(at, expectObject(at, page, 'Pass { slug, label, sections }.'), validKeys.page)
    const slug = expectSlug(`${at}.slug`, page.slug)
    if (slugs.includes(slug)) {
      throw optionError(`${at}.slug`, `"${slug}" is used twice`, 'Give each page its own slug.')
    }
    if (slug === 'id') {
      throw optionError(
        `${at}.slug`,
        '"id" is reserved for Payload\'s id field',
        'Choose another slug, such as "home".',
      )
    }
    slugs.push(slug)
    const where = `pages.${slug}`
    expectNonEmptyString(`${where}.label`, page.label, 'Name the page for editors.')
    expectReorder(where, page.reorder)
    resolveSectionReferences(where, page.sections, sectionSlugs, 'page')
  })
  return pages
}

export const resolveGlobals = (
  globals: GitPagesOptions['globals'],
  sectionSlugs: readonly string[],
  pages: readonly PageDefinition[],
): ResolvedGlobal[] => {
  if (globals === undefined) {
    return []
  }
  expectArray('globals', globals, 'Pass [{ slug, label, sections }].')
  const pageSlugs = pages.map(({ slug }) => slug)
  const slugs: string[] = []
  return globals.map((global, index) => {
    const at = `globals[${index}]`
    rejectUnknownKeys(
      at,
      expectObject(at, global, 'Pass { slug, label, sections }.'),
      validKeys.global,
    )
    const slug = expectSlug(`${at}.slug`, global.slug)
    if (pageSlugs.includes(slug) || slugs.includes(slug)) {
      throw optionError(
        `${at}.slug`,
        `"${slug}" is used by a page or another global`,
        'Give each page and global its own slug.',
      )
    }
    if (slug === 'id') {
      throw optionError(
        `${at}.slug`,
        '"id" is reserved for Payload\'s id field',
        'Choose another slug, such as "header".',
      )
    }
    slugs.push(slug)
    const where = `globals.${slug}`
    expectNonEmptyString(`${where}.label`, global.label, 'Name the global for editors.')
    expectReorder(where, global.reorder)
    resolveSectionReferences(where, global.sections, sectionSlugs, 'global')
    if (global.previewPage !== undefined && !pageSlugs.includes(global.previewPage)) {
      throw optionError(
        `${where}.previewPage`,
        `no page ${describe(global.previewPage)}`,
        `Use one of: ${pageSlugs.join(', ')}.`,
      )
    }
    return { ...global, previewPage: global.previewPage ?? pageSlugs[0] ?? '' }
  })
}
