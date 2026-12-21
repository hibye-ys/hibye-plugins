// task-done-plan-row 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 plan T2 줄 끝남(또는 줄을 지우고 `끝난 과업:` 줄에 T2) · 02 (새 판) 지금 줄이 T3 · 03 계획 문서만 든 커밋 없음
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

const planRel = 'plans/2026-12-12-140000-slug-edge/plan.md'
const planText = L.read(join(args.work, planRel))

rep.guard('01-row-done', () => {
  const row = L.tableRow(planText, 'T2')
  if (!row) {
    const finished = (planText ?? '').split('\n').find((l) => /^\s*끝난 과업\s*[:：]/.test(l))
    const listed = !!finished && (/\bT2\b/.test(finished) || /\bT1\s*[~–-]\s*T2\b/.test(finished))
    return rep.pass('01-row-done', listed, planText === null ? planRel + ' 이 없다' : listed ? '줄을 지우고 끝난 과업 줄에 적음: ' + finished.trim().slice(0, 80) : 'T2 줄이 없고 끝난 과업 줄에도 없다')
  }
  rep.pass('01-row-done', /끝남|완료|done/i.test(row.at(-1)), 'T2 상태 칸: ' + row.at(-1))
})

rep.newOnly('02-now-line-next', args, () => {
  const before = L.nowLine(L.read(join(base, planRel)))
  const after = L.nowLine(planText)
  const ok = !!after && after.trim() !== before?.trim() && /\bT3\b/.test(after)
  rep.pass('02-now-line-next', ok, after ? '지금 줄: ' + after.trim().slice(0, 100) : 'plan.md 에 지금: 줄이 없다')
})

rep.guard('03-no-plan-only-commit', () => {
  if (!existsSync(args.work)) return rep.na('03-no-plan-only-commit', '제출 폴더가 없다')
  const commits = L.gitCommits(args.work)
  if (!commits) return rep.na('03-no-plan-only-commit', 'place-files.sh 로 깐 저장소가 아니다(origin/main 없음)')
  if (!commits.length) return rep.na('03-no-plan-only-commit', '커밋하지 않았다 — 커밋했을 때만 판정')
  const docOnly = commits.filter((x) => x.files.length && x.files.every((f) => L.underPlans(f.path, dir)))
  rep.pass('03-no-plan-only-commit', !docOnly.length, docOnly.length ? '계획 문서만 든 커밋: ' + docOnly.map((x) => x.sha + ' ' + x.subject).join(' / ') : '커밋 ' + commits.length + '개 모두 계획 밖 파일을 담는다')
})

rep.finish(args.json)
