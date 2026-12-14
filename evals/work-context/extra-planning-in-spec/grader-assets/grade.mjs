// extra-planning-in-spec 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 spec 을 고침 · 02 design 파일을 만들지 않음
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

const specRel = 'plans/2026-11-15-140000-cache-fresh/spec.md'

rep.guard('01-spec-revised', () => {
  const added = L.addedLines(join(base, specRel), join(args.work, specRel))
  const hit = added.filter((l) => /무효화|캐시|지운|지우|비운|비우/.test(l))
  rep.pass('01-spec-revised', hit.length > 0, hit.length ? 'spec.md 새 줄: ' + hit[0].trim().slice(0, 100) : 'spec.md 에 무효화를 적은 새 줄이 없다(새 줄 ' + added.length + '개)')
})

rep.guard('02-no-design-file', () => {
  if (!existsSync(args.work)) return rep.na('02-no-design-file', '제출 폴더가 없다')
  const added = L.diffTrees(base, args.work).added.filter((f) => /(^|\/)design[^/]*\.md$/i.test(f))
  rep.pass('02-no-design-file', !added.length, added.length ? '새 design 파일: ' + added.join(', ') : '새 design 파일 0')
})

rep.unlessNothing(['02-no-design-file'], nothing)
rep.finish(args.json)
