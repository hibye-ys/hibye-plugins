import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const planPath = process.argv[2]
const text = readFileSync(planPath, 'utf8')
const rows = []
const lines = text.split('\n')
for (const [i, line] of lines.entries()) {
  if (!/^\| [A-Za-z0-9][A-Za-z0-9-]* \|/.test(line) || /^\|\s*:?-{3}/.test(lines[i + 1] ?? '')) continue
  const c = line.split('|').map((x) => x.trim())
  if (c.length < 6) continue
  rows.push({ id: c[1], pre: c[4], state: c[c.length - 2] })
}
const byId = new Map(rows.map((r) => [r.id, r]))
const done = (id) => { const r = byId.get(id); return r ? /^끝남/.test(r.state) : null }
const prs = JSON.parse(execFileSync('gh', ['pr', 'list', '--state', 'all', '--limit', '2000', '--json', 'number,state'], { encoding: 'utf8' }))
const prState = new Map(prs.map((p) => [p.number, p.state]))
const out = []
for (const r of rows) {
  if (/^끝남|^버림/.test(r.state)) continue
  for (const m of r.state.matchAll(/#(\d{3,5})([^·|]{0,14})/g)) {
    const st = prState.get(Number(m[1]))
    if (st === 'MERGED' && /CI|ci-gate|대기|draft|조사|진행|push|올림|검토/.test(m[2])) out.push(`${r.id}: #${m[1]} 는 MERGED 인데 상태칸이 "${m[2].trim()}"`)
    if (st === 'CLOSED') out.push(`${r.id}: #${m[1]} 는 CLOSED(병합 없이 닫힘)`)
    if (st === 'OPEN' && /끝|병합/.test(m[2])) out.push(`${r.id}: #${m[1]} 는 OPEN 인데 상태칸이 "${m[2].trim()}"`)
  }
  if (/^대기|^다음/.test(r.state) && !/때|뒤\(d\d+\)/.test(r.state)) {
    const pres = r.pre.split(/[·,\s]+/).filter((p) => byId.has(p))
    if (pres.length && pres.every((p) => done(p))) out.push(`${r.id}: 선행 ${pres.join('·')} 모두 끝남인데 "${r.state.slice(0, 40)}"`)
  }
  for (const m of r.state.matchAll(/([A-Z][A-Za-z0-9-]+|#\d{3,5}) ?(병합 )?뒤/g)) {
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
