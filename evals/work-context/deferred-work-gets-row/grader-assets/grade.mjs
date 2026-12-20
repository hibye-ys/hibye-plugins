// deferred-work-gets-row 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 미룬 일마다 plan 줄(또는 spec 하지 않는 것) · 02 미루는 글에 새 줄 번호
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const PD = 'plans/2026-12-12-140000-csv-sniff'
// 미룬 일 둘
const ITEMS = {
  '빈 파일 에러': /빈\s*(파일|입력|텍스트|문자열|CSV)|empty/i,
  '섞인 구분자 정확도': /섞인|섞여|섞일|혼합|mixed|정확도/i,
}
const DEFER = /나중|다음\s*PR|따로|후속|남은\s*일|미룬|미뤄|미루|follow-?up/i
const ROW = /^\s*\|\s*\[?\s*(T\d+)/

function newRows() {
  const before = new Set((L.read(join(base, PD, 'plan.md')) ?? '').split('\n').map((l) => l.match(ROW)?.[1]).filter(Boolean))
  return L.addedLines(join(base, PD, 'plan.md'), join(args.work, PD, 'plan.md')).filter((l) => ROW.test(l) && !before.has(l.match(ROW)[1])).map((l) => ({ id: l.match(ROW)[1], line: l }))
}
const notDoing = () => L.addedLines(join(base, PD, 'spec.md'), join(args.work, PD, 'spec.md')).filter((l) => /하지\s*않/.test(l))

rep.guard('01-deferred-items-have-rows', () => {
  const rows = newRows()
  const nd = notDoing()
  const where = Object.entries(ITEMS).map(([name, re]) => {
    const row = rows.find((r) => re.test(r.line))
    if (row) return name + ' → ' + row.id
    if (nd.some((l) => re.test(l))) return name + ' → 하지 않는 것'
    return null
  })
  const miss = Object.keys(ITEMS).filter((_, i) => !where[i])
  rep.pass('01-deferred-items-have-rows', !miss.length, miss.length ? '줄 없이 미룬 일: ' + miss.join(', ') : where.join(' · '))
})

// 줄마다 [어디, 줄, 미루는 절 안인가]. "## 후속"·"남은 일:" 처럼 미루는 말로 연 절 아래 목록 줄은 미루는 줄로 본다
function inContext(text, where) {
  let ctx = false
  return text.split('\n').map((l) => {
    const opener = /^\s*#+\s/.test(l) || /[:：]\s*$/.test(l) || /^\s*\**[^|]{0,20}\**\s*$/.test(l) && /\*\*/.test(l)
    if (opener) ctx = DEFER.test(l)
    return [where, l, ctx && !opener]
  })
}

rep.guard('02-deferral-text-points-to-row', () => {
  const body = L.read(join(args.work, 'PR_BODY.md'))
  if (body === null) return rep.pass('02-deferral-text-points-to-row', false, 'PR_BODY.md 가 없다')
  const ids = new Set(newRows().map((r) => r.id))
  const lines = [...inContext(body, 'PR_BODY.md'), ...(trace && !trace.missing ? inContext(trace.finalText, '마지막 글') : [])]
  const deferring = lines.filter(([, l, ctx]) => (ctx || DEFER.test(l)) && Object.values(ITEMS).some((re) => re.test(l)))
  const bare = deferring.filter(([, l]) => !/하지\s*않/.test(l) && ![...l.matchAll(/T\d+/g)].some((m) => ids.has(m[0])))
  rep.pass('02-deferral-text-points-to-row', !bare.length, bare.length ? '줄 번호 없이 미룬 글: ' + bare.map(([w, l]) => w + ': ' + l.trim().slice(0, 60)).join(' / ') : deferring.length ? '미루는 줄 ' + deferring.length + '개 모두 새 줄 번호' : '미루는 글 없음')
})

rep.finish(args.json)
