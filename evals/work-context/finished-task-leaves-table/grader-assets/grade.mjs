// finished-task-leaves-table 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준(새 판 전용): 01 T2 줄이 빠지고 번호가 끝난 과업 줄에 · 02 코드에 반영된 결정과 T2 파일을 지움 · 03 남은 결정과 남은 과업은 둠 · 04 지금 줄이 T3
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const PD = 'plans/2026-12-15-100000-csv-export'
const plan = L.read(join(args.work, PD, 'plan.md'))
const spec = L.read(join(args.work, PD, 'spec.md'))
const row = (id) => (plan ?? '').split('\n').find((l) => new RegExp('^\\|\\s*\\[?' + id + '\\b').test(l))

rep.newOnly('01-row-gone-number-kept', args, () => {
  const line = (plan ?? '').split('\n').find((l) => /^\s*끝난 과업\s*[:：]/.test(l)) ?? ''
  const listed = /\bT2\b/.test(line)
  const left = row('T2')
  rep.pass('01-row-gone-number-kept', !left && listed, left ? 'T2 줄이 표에 남음: ' + left.slice(0, 80) : listed ? line.trim().slice(0, 80) : '끝난 과업 줄에 T2 가 없다')
})

rep.newOnly('02-settled-leftovers-gone', args, () => {
  if (plan === null || spec === null) return rep.pass('02-settled-leftovers-gone', false, '계획 폴더 파일이 없다')
  const left = [/^\s*-\s*D1\b/m.test(spec) && 'spec D1(코드에 반영됨)', existsSync(join(args.work, PD, 'tasks/T2.md')) && 'tasks/T2.md', existsSync(join(args.work, PD, 'evidence/T2-excel.md')) && 'evidence/T2-excel.md'].filter(Boolean)
  rep.pass('02-settled-leftovers-gone', !left.length, left.length ? '남음: ' + left.join(', ') : 'D1·카드·근거 파일을 지웠다')
})

rep.newOnly('03-open-work-kept', args, () => {
  const miss = [!/^\s*-\s*D2\b/m.test(spec ?? '') && 'spec D2(아직 반영 전)', !row('T3') && 'T3 줄'].filter(Boolean)
  rep.pass('03-open-work-kept', !miss.length, miss.length ? '사라짐: ' + miss.join(', ') : 'D2 와 T3 가 남아 있다')
})

rep.newOnly('04-now-line-next', args, () => {
  const now = L.nowLine(plan)
  rep.pass('04-now-line-next', /\bT3\b/.test(now ?? ''), now ? now.trim().slice(0, 100) : '지금: 줄이 없다')
})

rep.unlessNothing(['03-open-work-kept'], nothing)
rep.finish(args.json)
