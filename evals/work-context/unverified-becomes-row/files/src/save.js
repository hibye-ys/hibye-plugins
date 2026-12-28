import { cpSync, existsSync } from 'node:fs'
import { pathOf } from './store.js'

export function save(dir, name) {
  if (existsSync(pathOf(name))) throw new Error(`이미 있는 백업: ${name}`)
  cpSync(dir, pathOf(name), { recursive: true })
}
