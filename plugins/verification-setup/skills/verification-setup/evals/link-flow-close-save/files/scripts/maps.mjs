import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export function parseTables(text) {
  const rows = []
  let header = null
  for (const line of text.split('\n')) {
    if (!line.startsWith('|')) {
      header = null
      continue
    }
    const cells = line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim())
    if (cells.every((c) => /^-+$/.test(c))) continue
    if (!header) header = cells
    else rows.push(Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])))
  }
  return rows
}

export const names = (cell) => [...(cell ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1])

export function readMaps(root) {
  const dir = join(root, 'testing/maps')
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => ({ file: `testing/maps/${f}`, rows: parseTables(readFileSync(join(dir, f), 'utf8')) }))
}
