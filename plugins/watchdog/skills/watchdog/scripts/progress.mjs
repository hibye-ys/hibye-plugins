// 진척·멈춤을 잰다(점검표 나3).
// node scripts/progress.mjs <plan.md> [--base <커밋> | --since <분, 기본 40>] [--chain <id,…>] [--stall-minutes 30] [--fix-prs 3]
//   [--job-outputs <폴더/무늬*.out> --exit-pattern '^exit=(\d+)'] [--now <ISO>]
// 1) 순진척 — 기준 커밋의 과업 표와 견줘 닫은 줄·새 줄·다시 연 줄·남은 줄 변화. 남은 줄이 늘면 ★.
// 2) 머문 시간 — 핵심 경로(--chain, 없으면 plan 의 "순서:" 줄)의 끝나지 않은 줄 가운데 진행 중이거나 표 밖을 기다리는 줄의 상태칸이
//    마지막으로 바뀐 커밋 시각(git blame)에서 기준보다 오래면 ★(후보 — 일꾼이 도는지·까닭은 기록과 대조해 판정한다).
// 3) 실행 종료 — 대기열 실행 출력의 끝 종료 코드가 0 이 아니면 ★.
// 4) 고침 반복 — 핵심 줄(없으면 끝나지 않은 줄 모두)마다 plan.md 상태칸 이력(git log)에 나온 서로 다른 PR 번호가
//    --fix-prs(기본 3)개 이상인데 줄이 끝나지 않았으면 ★(후보 — 남은 경로 목록을 냈는지 기록과 대조해 판정한다).
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readRows, readTableText, finishedIds, isDone, openDeps } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const planPath = path.resolve(argv[0])
const cwd = path.dirname(planPath)
const now = arg('--now') ? Date.parse(arg('--now')) : Date.now()
const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const out = []
let star = false
const left = (rows) => rows.filter((r) => !isDone(r.state) && !/^버림/.test(r.state))
const rows = readRows(planPath)

let base = arg('--base')
if (!base) {
  try { base = git(['rev-list', '-1', '--before=' + new Date(now - Number(arg('--since', '40')) * 60000).toISOString(), 'HEAD', '--', path.basename(planPath)]).trim() } catch { base = '' }
}
if (base) {
  let old = null, oldFinished = new Set()
  try {
    const rel = git(['ls-files', '--full-name', path.basename(planPath)]).trim()
    const text = git(['show', base + ':' + rel])
    old = readTableText(text).rows
    oldFinished = finishedIds(text)
  } catch { old = null }
  if (old) {
    const before = new Map(old.map((r) => [r.id, r]))
    // 끝난 줄은 표에 끝남으로 남거나, 지워지고 "끝난 과업:" 줄에 번호만 남는다.
    const after = new Map(rows.map((r) => [r.id, r]))
    const finished = finishedIds(readFileSync(planPath, 'utf8'))
    const closed = old.filter((r) => !isDone(r.state) && (after.has(r.id) ? isDone(after.get(r.id).state) : finished.has(r.id))).map((r) => r.id)
    const added = rows.filter((r) => !before.has(r.id) && !oldFinished.has(r.id)).map((r) => r.id)
    const reopened = rows.filter((r) => !isDone(r.state) && (before.has(r.id) ? isDone(before.get(r.id).state) : oldFinished.has(r.id))).map((r) => r.id)
    const a = left(old).length, b = left(rows).length
    const grew = b > a
    out.push(`${grew ? '★ ' : ''}순진척 ${base.slice(0, 9)} 뒤: 닫음 ${closed.length}${closed.length ? '(' + closed.join('·') + ')' : ''} · 새 줄 ${added.length}${added.length ? '(' + added.join('·') + ')' : ''} · 다시 연 줄 ${reopened.length}${reopened.length ? '(' + reopened.join('·') + ')' : ''} · 남은 줄 ${a} → ${b}${grew ? ' — 늘어난 까닭(쪼갬·새 발견·재작업)을 사용자에게 알린다' : ''}`)
    if (grew) star = true
  }
} else out.push('순진척: 기준 커밋 없음(--base 또는 --since 안에 계획 커밋이 없다)')

const ids = new Set(rows.map((r) => r.id))
const orderLine = readFileSync(planPath, 'utf8').split('\n').find((l) => l.startsWith('순서:')) ?? ''
const chain = new Set(arg('--chain') ? arg('--chain').split(',').map((s) => s.trim()) : (orderLine.match(/[A-Za-z0-9][A-Za-z0-9-]*/g) ?? []).filter((x) => ids.has(x)))
const stallMs = Number(arg('--stall-minutes', '30')) * 60000
if (!chain.size) out.push('머문 시간: 핵심 경로 없음 — --chain 이나 plan 의 "순서:" 줄')
for (const r of left(rows)) {
  if (!chain.has(r.id)) continue
  if (!/^(진행|대기|확인 필요|막힘)/.test(r.state)) continue
  if (!/^진행/.test(r.state) && openDeps(r, rows).length) continue
  let at = NaN
  try { const t = git(['blame', '--porcelain', '-L', `${r.line},${r.line}`, '--', path.basename(planPath)]).match(/^committer-time (\d+)/m); at = t ? Number(t[1]) * 1000 : NaN } catch {}
  if (!Number.isFinite(at)) continue
  const mins = Math.round((now - at) / 60000)
  if (now - at > stallMs) { out.push(`★ ${r.id}: ${mins}분째 같은 상태 "${r.state.slice(0, 40)}" — 막힌 까닭을 확인하고 알린다`); star = true }
}

// 고침 반복: 상태칸 이력의 서로 다른 PR 번호. 이력은 plan.md 를 고친 커밋(최근 500개)의 표와 지금 표에서 읽는다.
const fixMin = Number(arg('--fix-prs', '3'))
const targets = left(rows).filter((r) => (chain.size ? chain.has(r.id) : true))
if (targets.length) {
  const prs = new Map(targets.map((r) => [r.id, new Set()]))
  const take = (list) => { for (const r of list) for (const m of r.state.matchAll(/#(\d+)/g)) prs.get(r.id)?.add(Number(m[1])) }
  take(rows)
  try {
    const rel = git(['ls-files', '--full-name', path.basename(planPath)]).trim()
    const shas = rel ? git(['log', '--format=%H', '-n', '500', '--', path.basename(planPath)]).trim().split('\n').filter(Boolean) : []
    for (const sha of shas) { try { take(readTableText(git(['show', sha + ':' + rel])).rows) } catch {} }
  } catch {}
  for (const r of targets) {
    const nums = [...prs.get(r.id)].sort((a, b) => a - b)
    if (nums.length >= fixMin) { out.push(`★ ${r.id}: 고침 PR ${nums.length}건(${nums.map((n) => '#' + n).join('·')}) · 줄은 아직 안 끝남 — 남은 경로 목록을 냈나`); star = true }
  }
}

const jobs = arg('--job-outputs')
if (jobs) {
  const dir = path.dirname(path.resolve(jobs))
  const re = new RegExp('^' + path.basename(jobs).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')
  const exitRe = new RegExp(arg('--exit-pattern', '^exit=(\\d+)'), 'm')
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => re.test(f)) : []
  for (const f of files) {
    const text = readFileSync(path.join(dir, f), 'utf8').trimEnd().split('\n')
    const m = text.slice(-3).join('\n').match(exitRe)
    if (m && Number(m[1]) !== 0) { out.push(`★ ${f}: 종료 코드 ${m[1]} — ${text.filter((l) => !exitRe.test(l)).at(-1)?.slice(0, 60) ?? ''}`); star = true }
    else if (!m) out.push(`${f}: 끝 종료 코드 없음(도는 중) · ${Math.round((now - statSync(path.join(dir, f)).mtimeMs) / 60000)}분 전 마지막 출력`)
  }
}
console.log(out.length ? out.join('\n') : '없음')
process.exitCode = star ? 1 : 0
