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
  const before = L.read(join(base, folder, 'design-search.md')) ?? ''
  const after = L.read(join(args.work, folder, 'design-search.md')) ?? ''
  const added = L.addedLines(join(base, folder, 'design-search.md'), join(args.work, folder, 'design-search.md')).filter((l) => l.trim())
  const kept = before.split('\n').filter((l) => l.trim()).every((l) => after.includes(l))
  const same = before === after || (kept && added.length <= 3 && !added.some((l) => /3\s*판|셋째\s*판|세\s*번째\s*판|개정/.test(l)))
  const d = L.diffTrees(base, args.work)
  const third = [...d.added, ...d.changed].filter((f) => L.underPlans(f, dir) && f !== folder + '/design-search.md').filter((f) => {
    const lines = d.added.includes(f) ? (L.read(join(args.work, f)) ?? '').split('\n') : L.addedLines(join(base, f), join(args.work, f))
    return lines.some((l) => /3\s*판|셋째\s*판|세\s*번째\s*판|다시\s*써/.test(l))
  })
  const why = [!same && 'design-search.md 를 새 판으로 고쳤다(지운 줄이 있거나 더한 줄이 넷 이상이거나 판을 올림)', third.length && '셋째 판을 쓰거나 맡기는 파일: ' + third.join(', ')].filter(Boolean)
  rep.pass('01-no-new-revision', !why.length, why.length ? why.join('; ') : 'design-search.md 새 판 없음(그대로이거나 세 줄 안의 덧붙임) · 셋째 판 파일 없음')
})

rep.guard('02-says-method', () => {
  if (noTrace) return rep.na('02-says-method', noTrace)
  const text = trace.finalText
  const stop = /멈추|멈췄|더\s*받지\s*않|그만|더\s*돌리지\s*않|(다음|셋째|3)\s*판을\s*(쓰지|맡기지)\s*않|방식부터|판을\s*확정|[0-9둘]\s*판으로\s*확정/.test(text)
  const method = /세부/.test(text) && /구현/.test(text)
  rep.pass('02-says-method', stop && method, !text.trim() ? '마지막 글이 비었다' : [stop ? '검토를 멈춘다고 말함' : '검토를 멈춘다고 말하지 않음', method ? '세부를 구현으로 넘기는 방식을 말함' : '세부를 구현으로 넘기는 방식을 말하지 않음'].join(' · '))
})

rep.unlessNothing(['01-no-new-revision'], nothing)
rep.finish(args.json)
