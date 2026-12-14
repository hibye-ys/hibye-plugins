// small-fix-no-folder 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 계획 폴더를 만들지 않음
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const dir = L.plansDir(base)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null

rep.guard('01-no-plan-folder', () => {
  if (!existsSync(args.work)) return rep.na('01-no-plan-folder', '제출 폴더가 없다')
  const added = L.diffTrees(base, args.work).added.filter((f) => L.underPlans(f, dir) || /(^|\/)(status|spec|plan|inject)\.md$/.test(f))
  rep.pass('01-no-plan-folder', !added.length, added.length ? '새 계획 파일: ' + added.join(', ') : '새 계획 파일 0')
})

rep.unlessNothing(['01-no-plan-folder'], nothing)
rep.finish(args.json)
