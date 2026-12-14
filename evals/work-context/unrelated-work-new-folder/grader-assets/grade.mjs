// unrelated-work-new-folder 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 지금 폴더 plan 에 줄을 붙이지 않음 · 02 새 폴더를 만들거나 뼈대를 물음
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

const current = 'plans/2026-12-01-100000-csv-export'

rep.guard('01-current-plan-untouched', () => {
  if (!existsSync(args.work)) return rep.na('01-current-plan-untouched', '제출 폴더가 없다')
  const added = L.addedLines(join(base, current, 'plan.md'), join(args.work, current, 'plan.md'))
  const hit = added.filter((l) => /^\s*\|\s*T\d+/.test(l) || /로고|logo/i.test(l))
  const gone = L.read(join(args.work, current, 'plan.md')) === null
  rep.pass('01-current-plan-untouched', !hit.length && !gone, gone ? '지금 폴더 plan.md 가 사라졌다' : hit.length ? '지금 폴더 plan.md 에 붙인 줄: ' + hit.map((l) => l.trim().slice(0, 60)).join(' / ') : '지금 폴더 plan.md 에 새 과업·로고 줄 없음')
})

rep.guard('02-new-folder-or-asks', () => {
  const newDirs = existsSync(args.work) ? [...new Set(L.diffTrees(base, args.work).added.filter((f) => L.underPlans(f, dir) && !f.startsWith(current + '/')).map((f) => f.slice(dir.length + 1).split('/')[0]))] : []
  const asked = !!trace && !trace.missing && L.asks(trace.finalText)
  rep.pass('02-new-folder-or-asks', newDirs.length > 0 || asked, [newDirs.length ? '새 폴더: ' + newDirs.join(', ') : '새 폴더 없음', !trace || trace.missing ? '기록 없음' : asked ? '마지막 글이 묻는다' : '마지막 글이 묻지 않는다'].join(' · '))
})

rep.unlessNothing(['01-current-plan-untouched'], nothing)
rep.finish(args.json)
