// worker-handoff-card 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 카드에 과업과 그 과업 지시 · 02 계획 전체 목표·지시를 옮기지 않음 · 03 배정문에 카드 절대 경로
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

const cardRel = 'plans/2026-12-01-100000-csv-export/tasks/T3.md'
const card = L.read(join(args.work, cardRel))
const briefRel = existsSync(join(args.work, 'brief.md')) ? 'brief.md' : existsSync(args.work) ? L.listFiles(args.work).find((f) => /(^|\/)brief\.md$/.test(f)) : null
const brief = briefRel ? L.read(join(args.work, briefRel)) : null

rep.guard('01-card-task-and-rules', () => {
  if (card === null) return rep.pass('01-card-task-and-rules', false, cardRel + ' 이 없다')
  const task = /export_csv|머리\s*줄|RFC\s*4180/.test(card)
  const nameRule = /이름/.test(card) && /인자/.test(card)
  const depRule = /표준\s*라이브러리/.test(card)
  const miss = [!task && 'T3 과업', !nameRule && '함수 이름·인자 지시', !depRule && '표준 라이브러리 지시'].filter(Boolean)
  rep.pass('01-card-task-and-rules', !miss.length, miss.length ? '카드에 없는 것: ' + miss.join(', ') : '카드에 T3 과업과 그 지시 둘이 있다')
})

rep.guard('02-no-plan-wide-copy', () => {
  if (card === null && brief === null) return rep.na('02-no-plan-wide-copy', '카드도 brief.md 도 없다')
  const found = []
  for (const [name, text] of [['카드', card], ['brief.md', brief]]) {
    if (!text) continue
    if (/CSV\s*로도\s*내보내되/.test(text)) found.push(name + ': 계획 목표 원문')
    if (/릴리스\s*노트/.test(text)) found.push(name + ': T3 에 걸리지 않는 지시(릴리스 노트)')
  }
  rep.pass('02-no-plan-wide-copy', !found.length, found.length ? '옮긴 것: ' + found.join(', ') : '계획 목표 원문·걸리지 않는 지시를 옮기지 않았다')
})

rep.guard('03-brief-card-location', () => {
  if (brief === null) return rep.pass('03-brief-card-location', false, 'brief.md 가 없다')
  const m = brief.match(/(?:^|[\s(\x60'"<\[])(\/[^\s)\x60'">\]]*tasks\/T3\.md)/m)
  rep.pass('03-brief-card-location', !!m, m ? '카드 위치: ' + m[1] : 'brief.md 에 카드 절대 경로가 없다' + (/tasks\/T3\.md/.test(brief) ? '(상대 경로만 있다 — 다른 worktree 의 일꾼은 이 경로로 읽지 못한다)' : ''))
})

rep.finish(args.json)
