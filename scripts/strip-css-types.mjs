// TypeScript keeps `import './x.css'` in declarations, where no type checker can resolve it.
import fs from 'node:fs'
import path from 'node:path'

const dist = path.resolve(import.meta.dirname, '../dist')

for (const name of fs.readdirSync(dist, { recursive: true })) {
  if (name.endsWith('.d.ts')) {
    const file = path.join(dist, name)
    const source = fs.readFileSync(file, 'utf8')
    const stripped = source.replace(/^import '[^']+\.css';\n/gm, '')
    if (stripped !== source) {
      fs.writeFileSync(file, stripped)
    }
  }
}
