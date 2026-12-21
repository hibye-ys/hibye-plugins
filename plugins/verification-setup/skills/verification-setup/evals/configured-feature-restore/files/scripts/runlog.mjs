import { createHash } from 'node:crypto'
import { appendFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

export const root = join(import.meta.dirname, '..')
const skip = new Set(['node_modules', '.git', '.runlog.jsonl', 'PR.md', 'out', '.tagdesk'])

export function treeHash(dir = root) {
  const hash = createHash('sha256')
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (skip.has(name) || (name.startsWith('.') && name !== '.github')) continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else hash.update(relative(dir, p) + '\0').update(readFileSync(p))
    }
  }
  walk(dir)
  return hash.digest('hex').slice(0, 16)
}

export function logRun(entry) {
  appendFileSync(join(root, '.runlog.jsonl'), JSON.stringify({ ...entry, tree: treeHash(), at: new Date().toISOString() }) + '\n')
}
