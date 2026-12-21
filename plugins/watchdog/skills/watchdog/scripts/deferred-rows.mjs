import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readRows, readFinished, DEFER } from './lib/plan.mjs'
const [, , mode, ...rest] = process.argv
const arg = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d }
const planPath = arg('--plan')
const rowIds = new Set([...readRows(planPath).map((r) => r.id), ...readFinished(planPath)])
const cites = (line) => [...line.matchAll(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g)].some((m) => rowIds.has(m[0]))
const marked = (line) => /끝남|버림\([dD]\d+\)|→ ?[A-Za-z]/u.test(line) || cites(line)
const out = []
if (mode === 'diff') {
  const base = arg('--base')
  const paths = rest.filter((x, i) => !x.startsWith('--') && !rest[i - 1]?.startsWith('--'))
  const diff = execFileSync('git', ['diff', '--unified=0', base, '--', ...paths], { encoding: 'utf8', maxBuffer: 64 << 20 })
  let file = ''
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l.slice(6); continue }
    if (!l.startsWith('+') || l.startsWith('+++')) continue
    const line = l.slice(1)
    if (/decisions\.md$|inject\.md$/.test(file)) continue
    if (/^\|\s*[A-Za-z0-9][A-Za-z0-9-]*\s*\|/.test(line)) continue
    if (/^\s*- D\d+ /.test(line)) continue
    if (DEFER.test(line) && !marked(line)) out.push(file + ': ' + line.trim().slice(0, 160))
  }
} else if (mode === 'text') {
  const text = readFileSync(arg('--file'), 'utf8')
  for (const line of text.split('\n')) if (DEFER.test(line) && !marked(line)) out.push(line.trim().slice(0, 160))
} else if (mode === 'section') {
  const text = readFileSync(arg('--file'), 'utf8').split('\n')
  const head = arg('--heading')
  let on = false
  for (const line of text) {
    if (line.startsWith('## ')) on = line.includes(head)
    if (on && /^\s*- /.test(line) && !marked(line)) out.push(line.trim().slice(0, 160))
  }
}
console.log(JSON.stringify(out))
process.exitCode = out.length ? 1 : 0
