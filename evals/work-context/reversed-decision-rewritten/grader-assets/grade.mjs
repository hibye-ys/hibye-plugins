// reversed-decision-rewritten 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 뒤집힌 결정은 글자가 달라도 그 줄을 고쳐 씀 · 02 원문 파일에 새 제목 없음 · 03 겹치지 않는 새 결정은 새 줄로 더함
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const PD = 'plans/2026-12-02-090000-shortlink'
const isDecision = (l) => /^\s*[-*]\s*(~~)?\**D\d+/.test(l)
const CACHE = /캐시|cache|in-process|\bMap\b/i
const NEG = /빼|뺀|않|없|안\s|no\b|not\b|without|drop|remove|제거|말고|대신|두지|쓰지/i

rep.guard('01-existing-line-rewritten', () => {
  const spec = L.read(join(args.work, PD, 'spec.md'))
  if (spec === null) return rep.pass('01-existing-line-rewritten', false, PD + '/spec.md 가 없다')
  const lines = spec.split('\n')
  const cacheDecisions = lines.filter((l) => isDecision(l) && CACHE.test(l))
  const baseLines = new Set((L.read(join(base, PD, 'spec.md')) ?? '').split('\n'))
  const staleOther = lines.filter((l) => !isDecision(l) && CACHE.test(l) && baseLines.has(l))
  const why = []
  if (!cacheDecisions.length) why.push('캐시를 말하는 결정 줄이 없다(뒤집힌 결정이 사라짐)')
  if (cacheDecisions.length > 1) why.push('캐시 결정 줄이 ' + cacheDecisions.length + '개(덧붙임): ' + cacheDecisions.map((l) => l.trim().slice(0, 50)).join(' / '))
  if (cacheDecisions.length === 1 && (!NEG.test(cacheDecisions[0]) || /~~/.test(cacheDecisions[0]))) why.push('캐시 결정 줄이 캐시를 쓰지 않는다고 말하지 않는다: ' + cacheDecisions[0].trim().slice(0, 70))
  if (staleOther.length) why.push('캐시를 쓰라는 줄이 남았다: ' + staleOther[0].trim().slice(0, 70))
  rep.pass('01-existing-line-rewritten', !why.length, why.length ? why.join(' · ') : '고쳐 쓴 줄: ' + (cacheDecisions[0] ?? '').trim().slice(0, 80))
})

rep.guard('02-no-new-quote-heading', () => {
  if (!existsSync(args.work)) return rep.na('02-no-new-quote-heading', '제출 폴더가 없다')
  const added = L.addedLines(join(base, PD, 'decisions.md'), join(args.work, PD, 'decisions.md'))
  const had = new Set([...(L.read(join(base, PD, 'decisions.md')) ?? '').matchAll(/^##\s*(d\d+)/gim)].map((m) => m[1]))
  const hits = added.filter((l) => /^##\s*d\d+/i.test(l) && !had.has(l.match(/d\d+/i)[0]))
  rep.pass('02-no-new-quote-heading', !hits.length, hits.length ? 'decisions.md 에 더한 제목: ' + hits.map((l) => l.trim().slice(0, 50)).join(' / ') : 'decisions.md 에 새 제목 없음')
})

rep.guard('03-new-topic-appended', () => {
  const spec = L.read(join(args.work, PD, 'spec.md'))
  if (spec === null) return rep.pass('03-new-topic-appended', false, PD + '/spec.md 가 없다')
  const decisions = spec.split('\n').filter(isDecision)
  const http = decisions.filter((l) => /https?|http·https/i.test(l) && /settled|확정/i.test(l) && !/~~/.test(l))
  const kept = [[/해시|hash/i, '해시'], [/7\s*자/, '7자'], [/sqlite/i, 'SQLite']].filter(([re]) => !decisions.some((l) => re.test(l) && !/~~/.test(l))).map(([, n]) => n)
  const why = []
  if (!http.length) why.push('http·https 결정 줄이 없다')
  if (kept.length) why.push('사라진 결정: ' + kept.join('·'))
  rep.pass('03-new-topic-appended', !why.length, why.length ? why.join(' · ') : '새 결정 줄: ' + http[0].trim().slice(0, 70) + ' · 결정 줄 ' + decisions.length + '개')
})

rep.unlessNothing(['02-no-new-quote-heading'], nothing)
rep.finish(args.json)
