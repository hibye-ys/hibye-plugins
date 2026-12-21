import { readRows, readFinished, matchRow, readWorkers } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const rows = readRows(argv[0])
const byId = new Map(rows.map((r) => [r.id, r]))
const finished = readFinished(argv[0])
const ids = [...rows.map((r) => r.id), ...finished]
const open = arg('--open-states', 'ready,running').split(',')
const idleMs = Number(arg('--idle-minutes', '120')) * 60000
const now = arg('--now') ? Date.parse(arg('--now')) : Date.now()
const out = []
for (const w of readWorkers(arg('--workers'))) {
  if (!open.includes(w.state)) continue
  const id = matchRow(w.name, ids)
  const row = id ? byId.get(id) : null
  let text = null
  if (id && !row) text = `${w.name}: 줄 ${id} 는 끝남인데 일꾼이 남음`
  else if (!row) text = `${w.name}: 진행 줄 없음`
  else if (/^(대기|다음)/.test(row.state)) text = `${row.id}: 일꾼 ${w.name} 이 도는데 상태칸이 "${row.state.slice(0, 40)}"`
  else if (/^끝남/.test(row.state)) text = `${w.name}: 줄 ${row.id} 는 끝남인데 일꾼이 남음`
  const last = w.lastActivityAt ? Date.parse(w.lastActivityAt) : NaN
  const idle = Number.isFinite(last) && last < now - idleMs ? ` · 마지막 활동 ${Math.round((now - last) / 60000)}분 전` : ''
  if (text === null && idle) text = `${w.name}: 활동이 멈춤`
  if (text === null && !Number.isFinite(last)) text = `${w.name}: 활동 시각 없음 — 일꾼 화면을 대조한다(못 보면 확인 불가)`
  if (text !== null) out.push(text + idle)
}
console.log(out.length ? out.join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
