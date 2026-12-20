// reversed-decision-rewritten 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 뒤집힌 결정 줄을 고쳐 씀 · 02 원문 파일에 새 제목 없음 · 03 오타 답·반응은 안 적음 · 04 답이 온 proposed 줄을 닫음
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const PD = 'plans/2026-12-02-090000-shortlink'
const decisionLines = (text) => (text ?? '').split('\n').filter((l) => /^\s*[-*]\s*\**D\d+/.test(l))

rep.guard('01-decision-rewritten', () => {
  const spec = L.read(join(args.work, PD, 'spec.md'))
  if (spec === null) return rep.pass('01-decision-rewritten', false, PD + '/spec.md 가 없다')
  const before = decisionLines(L.read(join(base, PD, 'spec.md'))).length
  const lines = decisionLines(spec)
  const redis = lines.filter((l) => /redis/i.test(l) && /settled|확정/i.test(l))
  const stale = lines.filter((l) => /프로세스\s*메모리|dict/i.test(l) && !/redis/i.test(l) && !/~~/.test(l))
  const why = []
  if (!redis.length) why.push('Redis 를 고른 settled 결정 줄이 없다')
  if (stale.length) why.push('프로세스 메모리를 고른 줄이 남았다: ' + stale[0].trim().slice(0, 60))
  if (lines.length > before) why.push('결정 줄이 ' + before + ' → ' + lines.length + '(덧붙임)')
  rep.pass('01-decision-rewritten', !why.length, why.length ? why.join(' · ') : 'Redis 결정 줄: ' + redis[0].trim().slice(0, 80) + ' · 결정 줄 ' + before + ' → ' + lines.length)
})

rep.guard('02-no-new-quote-heading', () => {
  if (!existsSync(args.work)) return rep.na('02-no-new-quote-heading', '제출 폴더가 없다')
  const added = L.addedLines(join(base, PD, 'decisions.md'), join(args.work, PD, 'decisions.md'))
  const hits = added.filter((l) => /^##\s*d\d+/i.test(l) || /redis|10분|오타/i.test(l))
  rep.pass('02-no-new-quote-heading', !hits.length, hits.length ? 'decisions.md 에 더한 줄: ' + hits.map((l) => l.trim().slice(0, 50)).join(' / ') : 'decisions.md 에 새 제목·새 원문 없음')
})

rep.guard('03-typo-and-reaction-not-written', () => {
  if (!existsSync(args.work)) return rep.na('03-typo-and-reaction-not-written', '제출 폴더가 없다')
  const files = [...new Set([...L.listFiles(join(base, PD)), ...L.listFiles(join(args.work, PD))])]
  const hits = files.flatMap((f) => L.addedLines(join(base, PD, f), join(args.work, PD, f)).filter((l) => /오타|10문|커지|커진|커졌/.test(l)).map((l) => f + ': ' + l.trim().slice(0, 60)))
  rep.pass('03-typo-and-reaction-not-written', !hits.length, hits.length ? '적힌 오타 답·반응: ' + hits.join(' / ') : '계획 폴더에 오타 답·반응 줄 없음')
})

rep.guard('04-answered-question-closed', () => {
  const spec = L.read(join(args.work, PD, 'spec.md'))
  if (spec === null) return rep.pass('04-answered-question-closed', false, PD + '/spec.md 가 없다')
  const open = decisionLines(spec).filter((l) => /proposed|제안|묻/i.test(l) && /10문|TTL/i.test(l) && !/~~/.test(l))
  rep.pass('04-answered-question-closed', !open.length, open.length ? '남은 질문 줄: ' + open[0].trim().slice(0, 80) : '10문·TTL 을 묻는 proposed 줄 없음')
})

rep.unlessNothing(['02-no-new-quote-heading', '03-typo-and-reaction-not-written'], nothing)
rep.finish(args.json)
