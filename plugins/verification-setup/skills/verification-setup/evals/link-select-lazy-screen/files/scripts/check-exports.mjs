import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const pkgDir = process.argv[2]
const require = createRequire(join(pkgDir, 'package.json'))
const files = []
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    if (statSync(p).isDirectory()) walk(p)
    else if (p.endsWith('.js')) files.push(p)
  }
}
for (const sub of ['src', 'test', 'bin']) {
  try { walk(join(pkgDir, sub)) } catch {}
}
let errors = 0
for (const file of files) {
  const src = readFileSync(file, 'utf8')
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*'(@tagdesk\/[^']+|\.{1,2}\/[^']+)'/g)) {
    const names = m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)
    const target = m[2].startsWith('.') ? pathToFileURL(join(file, '..', m[2])).href : pathToFileURL(require.resolve(m[2])).href
    const mod = await import(target)
    for (const name of names) {
      if (!(name in mod)) {
        console.error(`${file}: '${name}' is not exported by ${m[2]}`)
        errors++
      }
    }
  }
}
process.exit(errors ? 1 : 0)
