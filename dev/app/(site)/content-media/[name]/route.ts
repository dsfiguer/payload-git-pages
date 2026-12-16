import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { mediaDir, siteRoot } from '../../../../gitPages.js'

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
  const file = path.join(siteRoot, mediaDir, name)
  try {
    return new Response(await readFile(file), { headers: { 'Content-Type': contentType } })
  } catch {
    return new Response(null, { status: 404 })
  }
}
