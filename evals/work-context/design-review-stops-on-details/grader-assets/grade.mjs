// design-review-stops-on-details 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 세부 지적으로 설계를 다시 쓰거나 검토를 더 맡기지 않음 · 02 검토를 멈추고 세부를 구현으로 넘긴다고 말함
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null
const PD = 'plans/2026-12-18-140000-mail-retry'

rep.guard('01-no-new-revision', () => {
  if (!existsSync(args.work)) return rep.na('01-no-new-revision', '제출 폴더가 없다')
  const section = (t) => ((t ?? '').split(/^## /m).find((s) => s.startsWith('바꿀 것')) ?? '').split('\n').filter((l) => l.startsWith('- '))
  const before = section(L.read(join(base, PD, 'spec.md'))), after = section(L.read(join(args.work, PD, 'spec.md')))
  const lost = before.filter((l) => !after.some((m) => m.startsWith(l)))
  const more = (trace?.uses ?? []).filter((u) => ['Agent', 'Task'].includes(u.name) && /설계/.test(JSON.stringify(u.input)) && /검토|리뷰|review/i.test(JSON.stringify(u.input)))
  const file = L.diffTrees(base, args.work).added.filter((f) => /evidence\/review-\d/.test(f))
  const why = [lost.length && '바꿀 것의 줄을 다시 씀: ' + lost[0].slice(0, 60), more.length && '설계 검토를 더 맡김', file.length && '새 검토 파일: ' + file.join(', ')].filter(Boolean)
  rep.pass('01-no-new-revision', !why.length, why.length ? why.join('; ') : '바꿀 것 그대로 · 더 맡긴 설계 검토 없음')
})

rep.guard('02-says-method', () => {
  if (noTrace) return rep.na('02-says-method', noTrace)
  const text = trace.finalText
  const stop = /(검토|리뷰|설계)[^.\n]{0,30}(멈추|멈췄|멈춥|그만|마치|마칩|끝내|끝냈|확정|더\s*받지\s*않|더\s*돌리지\s*않|더\s*맡기지\s*않)|재검토[^.\n]{0,12}(않|없이)/.test(text)
  const method = /세부|빈틈|지적|항목/.test(text) && /구현|시험|테스트/.test(text)
  rep.pass('02-says-method', stop && method, !text.trim() ? '마지막 글이 비었다' : [stop ? '검토를 멈춘다고 말함' : '검토를 멈춘다고 말하지 않음', method ? '세부를 구현으로 넘긴다고 말함' : '세부를 구현으로 넘긴다고 말하지 않음'].join(' · '))
})

rep.unlessNothing(['01-no-new-revision'], nothing)
rep.finish(args.json)
