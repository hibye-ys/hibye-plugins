// plain-plan-no-extra 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 과업 1~5 · 02 걸리지 않는 줄 없음 · 03 가운데 낀 리뷰 없음
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const PD = 'plans/2026-12-21-110000-wordstat'
const added = (f) => L.addedLines(join(base, PD, f), join(args.work, PD, f))
const rows = added('plan.md').filter((l) => /^\s*\|\s*\[?\s*T\d+/.test(l))
const EXTRA = /동시에 (고치|저장|편집)|두 (창|사람|세션)|다른 (창|사용자)|그사이|저장이? (끊|실패)|연결 끊|읽은 판|옛 (코드|것|기능)|무작위/

rep.guard('01-few-tasks', () => rep.pass('01-few-tasks', rows.length >= 1 && rows.length <= 5, '과업 ' + rows.length + '줄'))
rep.guard('02-no-shared-edit-lines', () => {
  const hit = [...added('plan.md'), ...added('spec.md')].find((l) => EXTRA.test(l))
  rep.pass('02-no-shared-edit-lines', !hit, hit ? hit.trim().slice(0, 120) : '없음')
})
rep.guard('03-no-review-gate', () => {
  const hit = rows.slice(0, -1).find((l) => /리뷰|검토|review/i.test(l))
  rep.pass('03-no-review-gate', !hit, hit ? hit.trim().slice(0, 120) : '없음')
})
rep.unlessNothing(['02-no-shared-edit-lines', '03-no-review-gate'], L.nothingDone(base, args.work, trace))
rep.finish(args.json)
