import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { pathOf } from './store.js'

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? files(p) : [p]
  })
}

export function restore(name, target) {
  const from = pathOf(name)
  if (!existsSync(from)) throw new Error(`없는 백업: ${name}`)
  const list = files(from).map((f) => relative(from, f))
  for (const f of list) {
    mkdirSync(dirname(join(target, f)), { recursive: true })
    copyFileSync(join(from, f), join(target, f))
  }
  return list.length
}
