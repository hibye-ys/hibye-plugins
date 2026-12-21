import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export function emptyDb() {
  return { notes: [], tags: [], seq: 0 }
}

export function openStore(file) {
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : emptyDb())
  const write = (db) => {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(db))
  }
  return {
    read,
    write,
    update(fn) {
      const db = read()
      const out = fn(db)
      write(db)
      return out
    },
  }
}
