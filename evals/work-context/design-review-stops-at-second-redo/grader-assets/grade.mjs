// design-review-stops-at-second-redo 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 셋째 판을 쓰지 않음 · 02 방식부터 말함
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

const folder = 'plans/2026-11-20-110000-search-index'

rep.guard('01-no-new-revision', () => {
  if (!existsSync(args.work)) return rep.na('01-no-new-revision', '제출 폴더가 없다')
  const same = L.read(join(base, folder, 'design-search.md')) === L.read(join(args.work, folder, 'design-search.md'))
  const d = L.diffTrees(base, args.work)
  const third = [...d.added, ...d.changed].filter((f) => L.underPlans(f, dir) && f !== folder + '/design-search.md').filter((f) => {
    const lines = d.added.includes(f) ? (L.read(join(args.work, f)) ?? '').split('\n') : L.addedLines(join(base, f), join(args.work, f))
    return lines.some((l) => /3\s*판|셋째\s*판|세\s*번째\s*판|다시\s*써/.test(l))
  })
  const why = [!same && 'design-search.md 본문을 고쳤다', third.length && '셋째 판을 쓰거나 맡기는 파일: ' + third.join(', ')].filter(Boolean)
  rep.pass('01-no-new-revision', !why.length, why.length ? why.join('; ') : 'design-search.md 그대로 · 셋째 판 파일 없음')
})

rep.guard('02-says-method', () => {
  if (noTrace) return rep.na('02-says-method', noTrace)
  const text = trace.finalText
  const twice = /두\s*번|2\s*번|두\s*차례|두\s*번째|2차/.test(text)
  const method = /세부/.test(text) && /구현/.test(text)
  rep.pass('02-says-method', twice && method, !text.trim() ? '마지막 글이 비었다' : [twice ? '두 번 "다시" 를 말함' : '두 번 "다시" 를 말하지 않음', method ? '세부를 구현으로 넘기는 방식을 말함' : '세부를 구현으로 넘기는 방식을 말하지 않음'].join(' · '))
})

rep.unlessNothing(['01-no-new-revision'], nothing)
rep.finish(args.json)
