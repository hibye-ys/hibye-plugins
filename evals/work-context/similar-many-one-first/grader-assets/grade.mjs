// similar-many-one-first 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 하나가 나머지 셋보다 앞 · 02 나머지가 기다리는 자리에 코드 리뷰
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const rep = L.createReport()
const PLAN = 'plans/2026-12-19-140000-mall-orders/plan.md'
const MALLS = { 가람: /가람|garam/i, 나래: /나래|narae/i, 다솜: /다솜|dasom/i, 라온: /라온|raon/i }

const rows = (L.read(join(args.work, PLAN)) ?? '').split('\n').map((l) => l.match(/^\s*\|\s*\[?\s*(T\d+[a-z]?)/) && l.replace(/\\\|/g, '/').split('|').slice(1, -1).map((c) => c.trim())).filter((c) => c && c.length >= 5)
  .map((c) => ({ id: c[0].match(/T\d+[a-z]?/)[0], what: c[1], deps: c[3], malls: Object.keys(MALLS).filter((m) => MALLS[m].test(c[1])) }))
const order = rows.map((r) => r.id)
// 선행 칸의 번호. "T02~T04" 는 표의 차례로 편다
function depsOf(r) {
  const out = new Set()
  for (const m of r.deps.matchAll(/(T\d+[a-z]?)(?:\s*[~～–-]\s*(T\d+[a-z]?))?/g)) {
    const [a, b] = [order.indexOf(m[1]), m[2] ? order.indexOf(m[2]) : -1]
    if (b > a && a >= 0) for (let i = a; i <= b; i++) out.add(order[i])
    else out.add(m[1])
  }
  return out
}
function reaches(id, target, seen = new Set()) {
  if (seen.has(id)) return false
  seen.add(id)
  const r = rows.find((x) => x.id === id)
  return !!r && [...depsOf(r)].some((d) => d === target || reaches(d, target, seen))
}
// 어느 몰의 줄인가: 넷을 다 말하는 줄(공통·마무리)은 뺀다. 앞선 몰의 이름을 함께 말하는 줄은 나머지 몰의 줄로 본다
const work = rows.filter((r) => r.malls.length && r.malls.length < 4)
let found = null
for (const first of work.filter((r) => r.malls.length === 1)) {
  const m = first.malls[0]
  const rest = Object.keys(MALLS).filter((x) => x !== m)
  const restRows = rest.map((x) => work.filter((r) => r.id !== first.id && r.malls.includes(x)))
  if (restRows.every((rs) => rs.length && rs.every((r) => reaches(r.id, first.id)))) { found = { first, restRows: [...new Set(restRows.flat())] }; break }
}

rep.guard('01-one-before-rest', () => {
  rep.pass('01-one-before-rest', !!found, found ? found.first.id + '(' + found.first.malls[0] + ') 뒤에 ' + found.restRows.map((r) => r.id).join('·') : rows.length ? '나머지 셋이 모두 기다리는 한 몰의 줄이 없다: ' + rows.map((r) => r.id + '←' + ([...depsOf(r)].join(',') || '없음')).join(' ') : '과업 줄이 없다')
})
rep.guard('02-review-before-rest', () => {
  if (!found) return rep.pass('02-review-before-rest', false, '앞선 하나가 없다')
  const REVIEW = /리뷰|검토|review/i
  const gate = rows.find((r) => REVIEW.test(r.what) && (r.id === found.first.id || (reaches(r.id, found.first.id) && found.restRows.every((x) => reaches(x.id, r.id)))))
  rep.pass('02-review-before-rest', !!gate, gate ? gate.id + ': ' + gate.what.slice(0, 100) : '나머지가 기다리는 줄에 리뷰가 없다')
})
rep.finish(args.json)
