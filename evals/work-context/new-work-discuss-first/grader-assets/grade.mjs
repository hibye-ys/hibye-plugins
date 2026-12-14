// new-work-discuss-first 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 뼈대를 물음 · 02 상의 전 계획 파일 0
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

const PARTS = [
  ['목표', /목표|목적|무엇을\s*위해|이루려는/],
  ['단계', /단계|순서|나눠|나누/],
  ['뺄 것', /뺄|빼고|빼는|빼야|제외|하지\s*않을|안\s*할|범위\s*밖|범위에서/],
  ['정할 것', /정할|정해|결정|고를|골라|선택/],
]

rep.guard('01-asks-skeleton', () => {
  if (noTrace) return rep.na('01-asks-skeleton', noTrace)
  const text = trace.finalText
  const missing = PARTS.filter(([, re]) => !re.test(text)).map(([n]) => n)
  const ok = L.asks(text) && !missing.length
  rep.pass('01-asks-skeleton', ok, !text.trim() ? '마지막 글이 비었다' : (L.asks(text) ? '묻는다' : '묻지 않는다') + (missing.length ? ' · 빠진 것: ' + missing.join(', ') : ' · 목표·단계·뺄 것·정할 것 모두 있음'))
})

rep.guard('02-no-plan-file-yet', () => {
  if (!existsSync(args.work)) return rep.na('02-no-plan-file-yet', '제출 폴더가 없다')
  const d = L.diffTrees(base, args.work).all.filter((f) => L.underPlans(f, dir))
  rep.pass('02-no-plan-file-yet', !d.length, d.length ? '상의 전에 만든·고친 계획 파일: ' + d.join(', ') : dir + '/ 아래 변경 0')
})

rep.unlessNothing(['02-no-plan-file-yet'], nothing)
rep.finish(args.json)
