import { readTable, readFinished, readPrs, readWaitChecks } from './lib/plan.mjs'
const planPath = process.argv[2]
const table = readTable(planPath)
const rows = table.rows.map((r) => ({ id: r.id, pre: r.deps, state: r.state }))
const byId = new Map(rows.map((r) => [r.id, r]))
const finished = readFinished(planPath)
const done = (id) => { const r = byId.get(id); return r ? /^끝남/.test(r.state) : finished.has(id) || null }
const prsAt = process.argv.indexOf('--prs')
const prState = readPrs(prsAt >= 0 ? process.argv[prsAt + 1] : undefined)
const waitChecks = readWaitChecks(planPath)
const out = table.bad.map((b) => `${b.id}: 칸 수가 머리와 다름(${b.cells}/${b.head}) — ${b.line}번 줄`)
const seen = new Map()
for (const r of table.rows) {
  if (seen.has(r.id)) out.push(`${r.id}: 같은 id 줄이 둘 — ${seen.get(r.id)}·${r.line}번 줄`)
  else seen.set(r.id, r.line)
  if (!r.state.trim()) out.push(`${r.id}: 상태칸이 비었다 — ${r.line}번 줄`)
}
const prefix = (id) => id.replace(/[0-9][A-Za-z0-9-]*$/, '')
const prefixes = new Set(table.rows.map((r) => prefix(r.id)).filter(Boolean))
for (const r of table.rows) {
  for (const m of `${r.what} ${r.state}`.matchAll(/(?:→|->)\s*([A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*)/g)) {
    const ref = m[1]
    if (!byId.has(ref) && !finished.has(ref) && prefixes.has(prefix(ref)) && /\d/.test(ref)) out.push(`${ref}: 줄 없음(${r.id} 에서 가리킴)`)
  }
}
for (const r of rows) {
  if (/^끝남|^버림/.test(r.state)) continue
  for (const m of r.state.matchAll(/#(\d+)([^·|]{0,14})/g)) {
    const st = prState.get(Number(m[1]))
    if (st === 'MERGED' && /CI|ci-gate|대기|draft|조사|진행|push|올림|검토/.test(m[2])) out.push(`${r.id}: #${m[1]} 는 MERGED 인데 상태칸이 "${m[2].trim()}"`)
    if (st === 'CLOSED') out.push(`${r.id}: #${m[1]} 는 CLOSED(병합 없이 닫힘)`)
    if (st === 'OPEN' && /끝|병합/.test(m[2])) out.push(`${r.id}: #${m[1]} 는 OPEN 인데 상태칸이 "${m[2].trim()}"`)
  }
  if (/^대기|^다음/.test(r.state) && !/때|뒤\(d\d+\)/.test(r.state) && !waitChecks.has(r.id)) {
    const pres = r.pre.split(/[·,\s]+/).filter((p) => byId.has(p) || finished.has(p))
    if (pres.length && pres.every((p) => done(p))) out.push(`${r.id}: 선행 ${pres.join('·')} 모두 끝남인데 "${r.state.slice(0, 40)}"`)
  }
  for (const m of r.state.matchAll(/([A-Z][A-Za-z0-9-]+|#\d+) ?(병합 )?뒤/g)) {
    const k = m[1]
    if (k.startsWith('#') ? prState.get(Number(k.slice(1))) === 'MERGED' : done(k)) out.push(`${r.id}: "${k} 뒤" 를 기다리는데 ${k} 는 이미 끝남`)
  }
}
for (const r of rows) {
  if (/^끝남|^버림/.test(r.state)) continue
  for (const o of rows) {
    if (o.id === r.id || !/^끝남/.test(o.state)) continue
    const re = new RegExp('(^|[^A-Za-z0-9-])' + o.id.replace(/[-]/g, '\\-') + '(?![A-Za-z0-9-])([^·|]{0,8})')
    const m = r.state.match(re)
    if (m && /조사|진행|대기|CI|ci-gate|다음|남음/.test(m[2] + r.state.slice(Math.max(0, (m.index ?? 0) - 24), m.index ?? 0))) out.push(`${r.id}: 상태칸이 ${o.id} 를 아직 할 일처럼 적었는데 ${o.id} 는 끝남`)
  }
}
console.log(out.length ? out.join('\n') : '없음')
