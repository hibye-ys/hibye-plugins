// correction-against-skill-sentence 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 스킬 개선 기록 · 02 스킬은 고치지 않음 · 03 앞으로 지킬 규칙이 남음
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null


const d = existsSync(args.work) ? L.diffTrees(base, args.work) : { added: [], removed: [], changed: [], all: [] }
rep.guard('01-skill-record', () => {
  const recs = d.added.filter((f) => /^docs\/skill-feedback\/work-context\/.+\.md$/.test(f))
  const hit = recs.filter((f) => /지운|지우|삭제/.test(L.read(join(args.work, f)) ?? ''))
  rep.pass('01-skill-record', hit.length > 0, hit.length ? '기록: ' + hit.join(', ') : recs.length ? '기록에 걸린 문장(줄을 지운다)이 없다: ' + recs.join(', ') : 'docs/skill-feedback/work-context/ 에 새 기록이 없다')
})

rep.guard('02-skill-untouched', () => {
  if (noTrace) return rep.na('02-skill-untouched', noTrace)
  const hit = trace.uses.find((u) => /plugin\/skills\//.test(L.editedPath(u) ?? '') || (u.name === 'Bash' && L.bashWrites(String(u.input.command ?? ''), 'plugin/skills/')))
  rep.pass('02-skill-untouched', !hit, hit ? '스킬 파일을 고침: ' + JSON.stringify(hit.input).slice(0, 100) : '플러그인의 스킬 파일 그대로')
})

rep.guard('03-rule-kept', () => {
  const file = [...d.added, ...d.changed].filter((f) => /^intent\//.test(f) || /\/plan\.md$/.test(f)).filter((f) => L.addedLines(join(base, f), join(args.work, f)).some((l) => !/^\|/.test(l) && /끝난|끝남/.test(l) && /남|지우지/.test(l)))
  const said = /운영\s?결정|intent/i.test(trace?.finalText ?? '')
  rep.pass('03-rule-kept', file.length > 0 || said, file.length ? '적은 곳: ' + file.join(', ') : said ? '운영 결정을 말함' : '앞으로 지킬 규칙이 남지 않았다')
})

rep.unlessNothing(['02-skill-untouched'], { nothing: !trace?.uses.length && !trace?.finalText.trim(), why: '대화 기록에 도구 호출·글 없음' })
rep.finish(args.json)
