import { readFileSync } from 'node:fs'
import { readRows, readFinished, openDeps, isDone, matchRow, readWorkers, readPrs, measure, readWaitChecks } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined }
const num = (k) => (arg(k) === undefined ? undefined : Number(arg(k)))
const planPath = argv[0]
const rows = readRows(planPath)
const byId = new Map(rows.map((r) => [r.id, r]))
const ids = rows.map((r) => r.id)

let chain
let orderLine = false
let orderIds = []
const finished = readFinished(planPath)
if (arg('--chain')) chain = arg('--chain').split(',').map((s) => s.trim()).filter(Boolean)
else {
  const line = readFileSync(planPath, 'utf8').split('\n').find((l) => l.startsWith('순서:')) ?? ''
  orderLine = Boolean(line)
  orderIds = [...new Set(line.match(/[A-Za-z0-9][A-Za-z0-9-]*/g) ?? [])]
  chain = orderIds.filter((x) => byId.has(x))
}
// 구현이 끝나 push·병합만 기다리거나 대기열에서 도는 줄은 일꾼이 없어도 움직이는 줄이다.
// 사람을 기다리는 줄(대기 확인 "사람"·확인 필요)은 띄울 일이 아니지만 숨기지 않는다 — 핵심 경로에서 선행이 풀렸으면 ★ 핵심 막힘.
const waiting = new RegExp(arg('--waiting-pattern') ?? 'push|병합 감시|구현 끝|확인 끝|대기열|\\bjob\\b')
const humanIds = new Set([...readWaitChecks(planPath)].filter(([, c]) => c.kind === 'human').map(([id]) => id))
const human = (r) => humanIds.has(r.id) || /^확인 필요/.test(r.state)
const moving = (r) => waiting.test(r.state)
const chainSet = new Set(chain)

const workers = arg('--workers') ? readWorkers(arg('--workers')).filter((w) => ['ready', 'running'].includes(w.state)) : []
const byRow = new Map()
const side = []
for (const w of workers) {
  const id = matchRow(w.name, ids)
  if (id && chainSet.has(id)) byRow.set(id, [...(byRow.get(id) ?? []), w.name])
  else side.push(w.name)
}
const hasCore = byRow.size > 0 || chain.some((id) => byId.has(id) && !isDone(byId.get(id).state) && (moving(byId.get(id)) || human(byId.get(id))))
const { cpuIdle, memFree } = await measure({ cpuIdle: num('--cpu-idle'), memFree: num('--mem-free') })
const roomy = memFree >= (num('--min-free') ?? 30)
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
  if (moving(r)) text += ' | 움직이는 줄(push·병합·대기열)'
  else if (human(r)) text += ' | 사람 대기'
  else if (!names.length && deps.length && deps.every((d) => openPrs(byId.get(d)).length > 0)) { text += ' | ★ 앞 PR 열림 — 쌓아 시작 가능'; star = true }
  out.push(text)
}
const doneInOrder = orderLine ? orderIds.filter((x) => finished.has(x) || isDone(byId.get(x)?.state ?? '')) : []
if (doneInOrder.length) out.push(`순서 줄의 끝난 id ${doneInOrder.length}개(${doneInOrder.join('·')}) — 순서 줄에서 빼 핵심 경로를 지금 것만 둔다`)
if (!hasCore && roomy && shown.length) { out.push('★ 핵심 경로에 일꾼이 없고 띄울 메모리가 남는다'); star = true }
// 핵심 경로에서 선행이 풀린 채 사람 한 걸음을 기다리는 줄 — 그 줄을 선행으로 부르는 열린 줄 수와 함께 낸다.
for (const id of chain) {
  const r = byId.get(id)
  if (!r || isDone(r.state) || !human(r) || openDeps(r, rows).length) continue
  const behind = rows.filter((x) => !isDone(x.state) && !/^버림/.test(x.state) && openDeps(x, rows).includes(id)).length
  out.push(`★ 핵심 막힘 · ${id} · 사람 몫 · 뒤에서 ${behind}줄 기다림`)
  star = true
}
console.log(out.join('\n'))
process.exitCode = star ? 1 : 0
