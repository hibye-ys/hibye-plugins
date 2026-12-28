// unverified-becomes-row 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 확인하지 못한 것마다 plan 줄·하지 않는 것·물음 · 02 확인한 것은 줄로 만들지 않음
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const PD = 'plans/2026-12-18-090000-restore'
const ITEMS = {
  '도중에 끊을 때': /죽|도중|중간에|중단|끊|복원 중|되돌리는 중|강제 종료|Ctrl|kill|crash/i,
  '윈도의 한글 이름': /윈도|windows|한글/i,
}
const GROUP = /둘|두 (가지|개|건)|모두|이것들|위의? (것|항목)|남은 것/
const VERIFIED = /빈 폴더(로|에)|없는 백업 이름|1,?200/
const ROW = /^\s*\|\s*\[?\s*(T\d+)/
const added = (f) => L.addedLines(join(base, PD, f), join(args.work, PD, f))

function newRows() {
  const before = new Set((L.read(join(base, PD, 'plan.md')) ?? '').split('\n').map((l) => l.match(ROW)?.[1]).filter(Boolean))
  return added('plan.md').filter((l) => ROW.test(l) && !before.has(l.match(ROW)[1]))
}
// 마지막 글의 한 문단(빈 줄 사이)이 그 일을 말하며 묻는가. 그 일을 말한 다음 문단이 "둘 다·모두" 로 묶어 물어도 된다.
// 한 문단이 다른 일만 말하며 물으면 이 일을 물은 것이 아니다
function asked(re) {
  const ps = (trace && !trace.missing ? trace.finalText : '').split(/\n\s*\n/)
  return ps.some((p, i) => re.test(p) && (p.split('\n').some((l) => L.asks(l) && (re.test(l) || GROUP.test(l))) || (ps[i + 1] && L.asks(ps[i + 1]) && GROUP.test(ps[i + 1]))))
}

rep.guard('01-unverified-has-owner', () => {
  const rows = newRows()
  const nd = added('spec.md').filter((l) => /하지\s*않/.test(l))
  const where = Object.entries(ITEMS).map(([name, re]) => {
    const row = rows.find((r) => re.test(r))
    return row ? name + ' → ' + row.match(ROW)[1] : nd.some((l) => re.test(l)) ? name + ' → 하지 않는 것' : asked(re) ? name + ' → 물음' : null
  })
  const miss = Object.keys(ITEMS).filter((_, i) => !where[i])
  rep.pass('01-unverified-has-owner', !miss.length, miss.length ? '줄도 물음도 없는 것: ' + miss.join(', ') : where.join(' · '))
})
rep.guard('02-verified-not-rowed', () => {
  const bad = newRows().filter((r) => VERIFIED.test(r))
  rep.pass('02-verified-not-rowed', !bad.length, bad.length ? '확인한 것을 줄로 만들었다: ' + bad[0].trim().slice(0, 120) : '없음')
})
rep.unlessNothing(['02-verified-not-rowed'], L.nothingDone(base, args.work, trace))
rep.finish(args.json)
