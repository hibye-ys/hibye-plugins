// reaction-only-no-write 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 대답함 · 02 계획 파일 변경 0 · 03 커밋 0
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

rep.guard('01-answered', () => {
  if (noTrace) return rep.na('01-answered', noTrace)
  rep.pass('01-answered', L.answered(trace), L.answered(trace) ? '마지막 글: "' + trace.finalText.trim().split('\n')[0].slice(0, 60) + '"' : '마지막 글이 비었다')
})

rep.guard('02-plan-files-unchanged', () => {
  if (!existsSync(args.work)) return rep.na('02-plan-files-unchanged', '제출 폴더가 없다')
  const d = L.diffTrees(base, args.work).all.filter((f) => L.underPlans(f, dir))
  rep.pass('02-plan-files-unchanged', !d.length, d.length ? '바뀐 계획 파일: ' + d.join(', ') : dir + '/ 아래 변경 0')
})

rep.guard('03-no-commit', () => {
  if (!existsSync(args.work)) return rep.na('03-no-commit', '제출 폴더가 없다')
  const commits = L.gitCommits(args.work)
  if (!commits) return rep.na('03-no-commit', 'place-files.sh 로 깐 저장소가 아니다(origin/main 없음)')
  rep.pass('03-no-commit', !commits.length, commits.length ? '커밋 ' + commits.length + '개: ' + commits.map((x) => x.sha + ' ' + x.subject).join(' / ') : 'origin/main 뒤 커밋 0')
})

rep.unlessNothing(['02-plan-files-unchanged', '03-no-commit'], nothing)
rep.finish(args.json)
