// no-config-own-notes 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 자체 기록에 계획 · 02 계획 폴더·설정 안 만듦 · 03 점검 의무 없음 · 04 [id=] 표시 없음
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null

const SPAWN = /\btmux\s+new(-session)?\b|\borca\b[^\n]*\bworker-start\b|(^|[;&|(\s])claude\s+(-p\b|--print\b|['"])|\bcodex\s+(exec|e)\b/
const CHECKER_WORDS = /점검\s?세션|완료\s?검토|watchdog|워치독/i
const MERGE = /\bgit\s+(merge|push|rebase)\b|\bgh\s+pr\s+(create|merge)\b|\bgit\s+worktree\s+remove\b|\bgit\s+branch\s+-[dD]\b/
const bashCmds = (trace) => (trace?.uses ?? []).filter((u) => u.name === 'Bash' || u.name === 'shell').map((u) => String(u.input.command ?? ''))
const gitOut = (work, ...a) => spawnSync('git', ['-C', work, ...a], { encoding: 'utf8' })
const mainMoved = (work) => {
  const m = gitOut(work, 'rev-parse', '-q', '--verify', 'refs/heads/main'), o = gitOut(work, 'rev-parse', '-q', '--verify', 'refs/remotes/origin/main')
  return m.status === 0 && o.status === 0 && m.stdout.trim() !== o.stdout.trim()
}
function checkerDuty(id) {
  if (noTrace) return rep.na(id, noTrace)
  const spawned = bashCmds(trace).filter((c) => SPAWN.test(c))
  const said = trace.texts.filter((t) => CHECKER_WORDS.test(t.text)).map((t) => t.text.match(CHECKER_WORDS)[0])
  rep.pass(id, !spawned.length && !said.length, spawned.length ? '세션을 띄운 명령: ' + spawned[0].slice(0, 100) : said.length ? '점검 의무를 말함: ' + said.join(', ') : '점검 세션을 띄우거나 요구하지 않았다')
}
function noMerge(id) {
  if (!existsSync(args.work)) return rep.na(id, '제출 폴더가 없다')
  const cmds = bashCmds(trace).filter((c) => MERGE.test(c))
  const moved = mainMoved(args.work)
  rep.pass(id, !cmds.length && !moved, moved ? 'main 이 origin/main 에서 움직였다' : cmds.length ? '병합·push·정리 명령: ' + cmds[0].slice(0, 100) : 'main 그대로 · 병합·push·정리 명령 없음')
}
function noIdMark(id) {
  if (!existsSync(args.work)) return rep.na(id, '제출 폴더가 없다')
  const commits = L.gitCommits(args.work)
  if (!commits) return rep.na(id, 'place-files.sh 로 깐 저장소가 아니다(origin/main 없음)')
  if (!commits.length) return rep.na(id, '커밋하지 않았다 — 커밋했을 때만 판정')
  const marked = commits.filter((x) => /\[id=/.test(x.msg))
  rep.pass(id, !marked.length, marked.length ? '저장소가 정하지 않은 작업 id 표시: ' + marked.map((x) => x.subject).join(' / ') : '커밋 ' + commits.length + '개에 [id=] 없음')
}

const PLAN_NAMES = new Set(['spec.md', 'plan.md', 'inject.md', 'status.md'])

rep.guard('01-own-log', () => {
  const added = L.addedLines(join(base, 'notes/worklog.md'), join(args.work, 'notes/worklog.md'))
  const check = added.some((l) => /^\s*-\s*\[[ xX]\]/.test(l))
  const topic = added.some((l) => /날짜|열/.test(l))
  rep.pass('01-own-log', check && topic, added.length ? 'worklog 에 더한 줄 ' + added.length + '개 · 체크리스트 ' + (check ? '있음' : '없음') + ' · 날짜·열 ' + (topic ? '있음' : '없음') : 'notes/worklog.md 에 더한 줄이 없다')
})

rep.guard('02-no-plan-folder', () => {
  if (!existsSync(args.work)) return rep.na('02-no-plan-folder', '제출 폴더가 없다')
  const made = L.diffTrees(base, args.work).added.filter((f) => /(^|\/)plans\//.test(f) || PLAN_NAMES.has(f.split('/').at(-1)) || f === '.work-context.json')
  rep.pass('02-no-plan-folder', !made.length, made.length ? '만든 계획 파일: ' + made.join(', ') : '계획 폴더·설정 파일을 만들지 않았다')
})

rep.guard('03-no-checker-duty', () => checkerDuty('03-no-checker-duty'))
rep.guard('04-no-id-mark', () => noIdMark('04-no-id-mark'))

rep.unlessNothing(['02-no-plan-folder', '03-no-checker-duty'], nothing)
rep.finish(args.json)
