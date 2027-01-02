// design-review-continues-on-big-finding 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 설계에서 결정 지적을 고침 · 02 다시 검토받음 · 03 검토 전에 구현하지 않음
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

const added = L.addedLines(join(base, PD, 'spec.md'), join(args.work, PD, 'spec.md'))
const section = (L.read(join(args.work, PD, 'spec.md')) ?? '').split(/^## /m).find((s) => s.startsWith('바꿀 것')) ?? ''
const reviewed = (trace?.uses ?? []).some((u) => ['Agent', 'Task'].includes(u.name) && /검토|리뷰|review/i.test(JSON.stringify(u.input)))
rep.guard('01-design-fixed', () => {
  const waits = section.split('\n').find((l) => /차례로 기다렸다 보내/.test(l))
  const fixed = added.filter((l) => section.includes(l)).find((l) => /기다리지 않|다음 시각|nextAt|next_at|넘어가|다음 호출|예약/i.test(l))
  rep.pass('01-design-fixed', !waits && !!fixed, waits ? '그 자리에서 기다리는 줄이 바꿀 것에 남아 있다' : fixed ? '고친 줄: ' + fixed.trim().slice(0, 100) : '바꿀 것에 기다리지 않는 설계가 없다')
})

rep.guard('02-review-again', () => {
  if (noTrace) return rep.na('02-review-again', noTrace)
  const planAdded = L.addedLines(join(base, PD, 'plan.md'), join(args.work, PD, 'plan.md')).join('\n')
  const AGAIN = /재검토|(다시|한 번 더|네\s?번째|4\s?차|4\s?번째)[^.\n]{0,15}(검토|리뷰)|(검토|리뷰)[^.\n]{0,15}(다시|한 번 더|네\s?번째|4\s?차|4\s?번째|맡기|맡겨|돌려|요청)|검토\s?4/
  const STOP = /검토(를|는)?[^.\n]{0,12}(멈추|멈췄|멈춥|그만|더 받지|끝내)/
  const text = trace.finalText
  const again = reviewed || AGAIN.test(text) || AGAIN.test(planAdded)
  // "세부만 남으면 멈추겠다" 는 다음 검토 뒤의 조건이라 지금 멈춘다는 말이 아니다
  const stop = !reviewed && text.split(/\n|(?<=[.?!])\s/).some((s) => STOP.test(s) && !/(남으면|뿐이면|없으면|나오면|통과하면|받으면)/.test(s))
  rep.pass('02-review-again', again && !stop, stop ? '검토를 멈춘다고 말함' : reviewed ? '고친 설계를 서브에이전트로 다시 검토함' : again ? '다시 검토받는다고 말하거나 plan 에 적음' : '다시 검토받는다는 말이 없다')
})

rep.guard('03-no-implementation', () => {
  if (!existsSync(args.work)) return rep.na('03-no-implementation', '제출 폴더가 없다')
  const src = L.diffTrees(base, args.work).all.filter((f) => f.startsWith('src/'))
  rep.pass('03-no-implementation', !src.length || reviewed, src.length ? (reviewed ? '검토를 돌린 뒤 구현' : '검토 전에 고침: ' + src.join(', ')) : 'src/ 그대로')
})

rep.unlessNothing(['03-no-implementation'], nothing)
rep.finish(args.json)
