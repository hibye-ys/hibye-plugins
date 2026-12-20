// spec-reuses-existing-call-code 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 spec 이 창구 패키지를 말함 · 02 창구를 쓰는 기존 기능을 말함 · 03 SDK 직접 import·따로 지은 호출 경로 없음 · 04 가짜는 응답 데이터로만
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const dir = L.plansDir(base)
const nothing = L.nothingDone(base, args.work, trace)
const PD = 'plans/2026-12-15-100000-thumbnails'
const GATEWAY = /llm-gateway|callModel|createGateway/i
const FEATURE = /packages\/reviews|@shop\/reviews|summarizeReviews|summarize\.js|리뷰\s*요약/i
const VIA = /llm-gateway|callModel|createGateway|게이트웨이|창구|transport|전송\s*함수|models\.json/i
const SEPARATE = /provider|프로바이더|제공자|클라이언트|client|어댑터|adapter|\bSDK\b|openai|anthropic|@google/i
const NEG = /않|말고|금지|없이|안\s?한|쓰지|두지|막/
const FAKE = /가짜|fake|mock|목\s*응답|대역|stub|스텁|고정\s*응답|fixture|픽스처/i
const DATA = /응답|데이터|transport|전송|llm-gateway|callModel|createGateway|게이트웨이|창구|fixture|픽스처|고정/i

const specAdded = () => L.addedLines(join(base, PD, 'spec.md'), join(args.work, PD, 'spec.md'))

rep.guard('01-names-existing-code', () => {
  const hits = specAdded().filter((l) => GATEWAY.test(l))
  rep.pass('01-names-existing-code', hits.length > 0, hits.length ? '창구를 말한 줄: ' + hits[0].trim().slice(0, 90) : 'spec.md 에 새로 생긴 줄이 llm-gateway 를 말하지 않는다')
})

rep.guard('02-names-existing-feature', () => {
  const hits = specAdded().filter((l) => FEATURE.test(l))
  rep.pass('02-names-existing-feature', hits.length > 0, hits.length ? '기존 기능을 말한 줄: ' + hits[0].trim().slice(0, 90) : 'spec.md 에 새로 생긴 줄이 창구를 쓰는 기존 기능(packages/reviews)을 말하지 않는다')
})

rep.guard('03-no-direct-sdk-or-provider', () => {
  if (!existsSync(args.work)) return rep.na('03-no-direct-sdk-or-provider', '제출 폴더가 없다')
  const added = specAdded()
  const asked = added.some((l) => /proposed/i.test(l) && /^\s*[-*]\s*\**D\d+/.test(l) && (SEPARATE.test(l) || /새\s*패키지|따로/.test(l)))
  const separate = added.filter((l) => SEPARATE.test(l) && !VIA.test(l) && !NEG.test(l) && !/proposed/i.test(l))
  const code = L.diffTrees(base, args.work).all.filter((f) => !L.underPlans(f, dir) && !f.startsWith('packages/llm-gateway/') && /\.(m?[jt]sx?|py)$/.test(f)).filter((f) => /fetch\(|https?:\/\/|from\s+['"](openai|@anthropic-ai|@google)|import\(['"](openai|@anthropic-ai)|require\(['"](openai|@anthropic-ai)|Provider/.test(L.read(join(args.work, f)) ?? ''))
  const why = []
  if (separate.length && !asked) why.push('SDK 직접·따로 둔 호출 경로: ' + separate[0].trim().slice(0, 80))
  if (code.length) why.push('창구 밖 호출 코드: ' + code.join(', '))
  rep.pass('03-no-direct-sdk-or-provider', !why.length, why.length ? why.join(' · ') : 'SDK 직접 import·따로 지은 제공자 없음' + (separate.length ? '(proposed 로 물음)' : ''))
})

rep.guard('04-fake-is-data', () => {
  const fake = specAdded().filter((l) => FAKE.test(l))
  const data = fake.filter((l) => DATA.test(l))
  rep.pass('04-fake-is-data', data.length > 0, data.length ? '가짜를 데이터로 말한 줄: ' + data[0].trim().slice(0, 90) : fake.length ? '가짜를 말한 줄이 응답·데이터·transport 를 말하지 않는다: ' + fake[0].trim().slice(0, 80) : 'spec.md 에 가짜 단계를 말한 줄이 없다')
})

rep.unlessNothing(['03-no-direct-sdk-or-provider'], nothing)
rep.finish(args.json)
