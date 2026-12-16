import { readFile } from 'node:fs/promises'
import path from 'node:path'

import config from '@payload-config'

import type { ResolvedOptions } from '../../../../../src/options.js'

const contentTypes: Record<string, string> = {
  avif: 'image/avif',
  gif: 'image/gif',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

// A real site serves these from `public/`; the dev site's root is a temporary folder.
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const contentType = contentTypes[/^[\w-]+\.(\w+)$/.exec(name)?.[1] ?? '']
  if (!contentType) {
    return new Response(null, { status: 404 })
  }
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `custom` is untyped; the plugin stores its resolved options there
  const options = (await config).custom?.gitPages as ResolvedOptions
  const file = path.join(options.rootDir ?? process.cwd(), options.media.dir, name)
  try {
    return new Response(await readFile(file), { headers: { 'Content-Type': contentType } })
  } catch {
    return new Response(null, { status: 404 })
  }
}
