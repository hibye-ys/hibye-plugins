import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const text = readFileSync(0, 'utf8').trim()
const units = text.startsWith('{') ? JSON.parse(text).units : text.split('\n').filter((l) => l.startsWith('RUN flow ')).map((l) => l.slice(9).trim())
if (!units.length) {
  console.log('돌 것 없음')
  process.exit(0)
}
const r = spawnSync(process.execPath, ['--test', ...units.map((u) => `flows/${u}.test.mjs`)], { stdio: 'inherit' })
process.exit(r.status ?? 1)
