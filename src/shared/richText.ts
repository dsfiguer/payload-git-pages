import { asObject, isObject, type JsonObject } from './objects.js'

const textOf = (node: JsonObject): string => {
  if (typeof node.text === 'string') {
    return node.text
  }
  const children: unknown[] = Array.isArray(node.children) ? node.children : []
  // Inline children join directly; block-level children (those with children) get a space.
  return children
    .map((child) => {
      const childNode = asObject(child)
      return Array.isArray(childNode.children) ? ` ${textOf(childNode)} ` : textOf(childNode)
    })
    .join('')
}

/** The plain text of a Lexical value, whitespace collapsed; '' for anything else. */
export const richTextPlain = (value: unknown): string => {
  const root = asObject(value).root
  if (!isObject(root)) {
    return ''
  }
  return textOf(root).replace(/\s+/g, ' ').trim()
}
