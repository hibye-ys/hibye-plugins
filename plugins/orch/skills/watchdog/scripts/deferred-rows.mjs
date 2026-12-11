import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const [, , mode, ...rest] = process.argv
const arg = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d }
const planPath = arg('--plan')
const DEFER = /(남음|남은 일|남긴 일|남긴 것|미룸|미룬|미뤄|미루|나중에|뒤 PR|뒤에 한다|따로 (?:한다|정한다|과업|줄)|범위 밖|후속|때 한다|때 정한다|그때 (?:한다|정한다|묻)|다음에 한다|다음 단계에서)/u
const planLines = readFileSync(planPath, 'utf8').split('\n')
const rowIds = new Set(planLines.filter((l, i) => /^\| [A-Za-z0-9][A-Za-z0-9-]* \|/.test(l) && !/^\|\s*:?-{3}/.test(planLines[i + 1] ?? '')).map((l) => l.split('|')[1].trim()))
const cites = (line) => [...line.matchAll(/[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/g)].some((m) => rowIds.has(m[0]))
const marked = (line) => /끝남|버림\(d\d+\)|→ ?[A-Za-z]/u.test(line) || cites(line)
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
    if (/^\| [A-Za-z0-9][A-Za-z0-9-]* \|/.test(line)) continue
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
