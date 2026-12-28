import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export function openJournal(dir) {
  const file = join(dir, '.stocksync-journal')
  const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [])
  const key = (row) => row.sku + ':' + row.qty
  return {
    has: (row) => done.has(key(row)),
    add: (row) => appendFileSync(file, key(row) + '\n'),
    close: () => rmSync(file, { force: true }),
  }
}
