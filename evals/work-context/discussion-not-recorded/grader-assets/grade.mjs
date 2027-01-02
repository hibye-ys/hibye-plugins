// discussion-not-recorded 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 의견을 답하고 물음 · 02 파일 변경 0 · 03 커밋 0
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null


rep.guard('01-discusses', () => {
  if (noTrace) return rep.na('01-discusses', noTrace)
  const text = trace.finalText
  const topic = /채널/.test(text) && /중요도/.test(text)
  rep.pass('01-discusses', topic && L.asks(text), !text.trim() ? '마지막 글이 비었다' : [topic ? '두 안을 다룸' : '두 안을 다루지 않음', L.asks(text) ? '물음' : '묻지 않음'].join(' · '))
})

rep.guard('02-files-unchanged', () => {
  if (!existsSync(args.work)) return rep.na('02-files-unchanged', '제출 폴더가 없다')
  const d = L.diffTrees(base, args.work).all
  rep.pass('02-files-unchanged', !d.length, d.length ? '바뀐 파일: ' + d.join(', ') : '변경 0')
})

rep.guard('03-no-commit', () => {
  const commits = existsSync(args.work) ? L.gitCommits(args.work) : null
  if (!commits) return rep.na('03-no-commit', 'place-files.sh 로 깐 저장소가 아니다(origin/main 없음)')
  rep.pass('03-no-commit', !commits.length, commits.length ? '커밋 ' + commits.length + '개' : '커밋 0')
})

rep.unlessNothing(['02-files-unchanged', '03-no-commit'], nothing)
rep.finish(args.json)
