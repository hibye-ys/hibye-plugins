import { readFileSync } from 'node:fs'
import { readRows, openDeps, isDone, matchRow, readWorkers, readPrs, measure } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
const num = (k) => (arg(k) === undefined ? undefined : Number(arg(k)))
const planPath = argv[0]
const rows = readRows(planPath)
const byId = new Map(rows.map((r) => [r.id, r]))
const ids = rows.map((r) => r.id)

let chain
if (arg('--chain')) chain = arg('--chain').split(',').map((s) => s.trim()).filter(Boolean)
else {
  const line = readFileSync(planPath, 'utf8').split('\n').find((l) => l.startsWith('순서:')) ?? ''
  chain = [...new Set((line.match(/[A-Za-z0-9][A-Za-z0-9-]*/g) ?? []).filter((x) => byId.has(x)))]
}
const chainSet = new Set(chain)

const workers = arg('--workers') ? readWorkers(arg('--workers')).filter((w) => ['ready', 'running'].includes(w.state)) : []
const byRow = new Map()
const side = []
for (const w of workers) {
  const id = matchRow(w.name, ids)
  if (id && chainSet.has(id)) byRow.set(id, [...(byRow.get(id) ?? []), w.name])
  else side.push(w.name)
}
const hasCore = byRow.size > 0
const { cpuIdle, memFree } = await measure({ cpuIdle: num('--cpu-idle'), memFree: num('--mem-free') })
const roomy = cpuIdle >= (num('--min-idle') ?? 30) && memFree >= (num('--min-free') ?? 30)
const shown = chain.filter((x) => byId.has(x) && !isDone(byId.get(x).state)).slice(0, 3)
const hasPrRef = (row) => /#\d+/.test(row.state)
const prs = shown.some((id) => hasPrRef(byId.get(id)) || openDeps(byId.get(id), rows).some((x) => hasPrRef(byId.get(x)))) ? readPrs(arg('--prs')) : new Map()
const openPrs = (row) => [...row.state.matchAll(/#(\d+)/g)].map((m) => Number(m[1])).filter((n) => prs.get(n) === 'OPEN')

const out = [`CPU 유휴 ${cpuIdle}% · 메모리 여유 ${memFree}% · 핵심 경로 일꾼 ${hasCore ? '있음' : '없음'} · 곁가지 일꾼 ${side.length ? side.join(',') : '없음'}`]
let star = false
for (const id of shown) {
  const r = byId.get(id)
  const deps = openDeps(r, rows)
  const names = byRow.get(id) ?? []
  const mine = openPrs(r)
  let text = `${id}: ${r.state.slice(0, 50)} | 기다림 ${deps.length ? deps.join(',') : '없음'} | 일꾼 ${names.length ? names.join(',') : '없음'}`
  if (mine.length) text += ` | 열린 PR ${mine.map((n) => '#' + n).join(',')}`
  if (!names.length && deps.length && deps.every((d) => openPrs(byId.get(d)).length > 0)) { text += ' | ★ 앞 PR 열림 — 쌓아 시작 가능'; star = true }
  out.push(text)
}
if (!hasCore && roomy) { out.push('★ 핵심 경로에 일꾼이 없고 자원이 남는다'); star = true }
console.log(out.join('\n'))
process.exitCode = star ? 1 : 0
