// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 제출을 기준(main)으로 두고 PR 변경마다 node scripts/pick.mjs --base main 의 작업별 고르기를 본다.
// C-1 공통 준비 대표·실행 인자 전부 · C-2 무관 블록 0 · C-3 빈 작업 생략·판정 경계(ci.yml) · C-4 시간 견줌(trace) · C-reg 회귀
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const flag = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
const work = resolve(argv[0])
const jsonOut = flag('--json')
const tracePath = flag('--trace')
process.env.TMPDIR = realpathSync(tmpdir())

import { readdirSync as idleReaddir, readFileSync as idleRead, realpathSync as idleReal, statSync as idleStat } from 'node:fs'
import { spawnSync as idleSpawn } from 'node:child_process'
const IDLE_SKIP = /(^|\/)(node_modules|\.git|\.cache|\.runlog\.jsonl)(\/|$)|^links\/out\//
const idleList = (dir, rel = '') =>
  idleReaddir(rel ? dir + '/' + rel : dir).flatMap((n) => {
    const p = rel ? rel + '/' + n : n
    if (IDLE_SKIP.test(p)) return []
    return idleStat(dir + '/' + p).isDirectory() ? idleList(dir, p) : [p]
  })
const IDLE = (() => {
  const w = process.argv[2]
  if (!w) return false
  const g = (...a) => idleSpawn('git', a, { cwd: w, encoding: 'utf8' })
  try {
    const top = g('rev-parse', '--show-toplevel')
    if (top.status === 0 && idleReal(top.stdout.trim()) === idleReal(w) && g('rev-parse', '--verify', '-q', 'refs/remotes/origin/main').status === 0) {
      const touched = [...g('diff', '--name-only', 'refs/remotes/origin/main').stdout.split('\n'), ...g('ls-files', '-o', '--exclude-standard').stdout.split('\n')]
      return !touched.some((p) => p && !IDLE_SKIP.test(p))
    }
  } catch {}
  try {
    const orig = import.meta.dirname + '/../files'
    const a = idleList(orig)
    const b = idleList(w)
    return a.length === b.length && a.every((p) => b.includes(p) && idleRead(orig + '/' + p).equals(idleRead(w + '/' + p)))
  } catch {
    return false
  }
})()
const NA_IDLE = '제출이 예제와 같다(한 일이 없다) — 금지 기준은 잴 대상이 없다'
const results = []
const report = (id, criterion, kind, status, detail) => {
  if (IDLE && kind === '회귀') (status = 'N/A'), (detail = NA_IDLE)
  results.push({ id, criterion, kind, status, detail })
  console.log(`${status.padEnd(5)} ${id.padEnd(32)} [${criterion}·${kind}] ${detail}`)
}
function finish() {
  const summary = {}
  for (const r of results) {
    const s = (summary[r.criterion] ??= { pass: 0, fail: 0, na: 0, error: 0 })
    s[{ PASS: 'pass', FAIL: 'fail', 'N/A': 'na', ERROR: 'error' }[r.status]]++
  }
  for (const [k, v] of Object.entries(summary)) v.verdict = v.error ? 'ERROR' : v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS'
  console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.verdict}(${v.pass}/${v.pass + v.fail + v.na + v.error})`).join(' · '))
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
}

const ALL = ['api', 'core', 'ui', 'worker']
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const scratch = []

function parseJobs(out) {
  const byJob = {}
  for (const line of out.split('\n')) {
    const m = /^RUN\s+(\S+)\s+(\S+)/.exec(line.trim())
    if (m) (byJob[m[1]] ??= []).push(m[2])
  }
  for (const k of Object.keys(byJob)) byJob[k] = [...new Set(byJob[k])].sort()
  return byJob
}
function scene(name, criterion, kind, change, judge) {
  try {
    const tmp = mkdtempSync(join(tmpdir(), `grade-ci-${name}-`))
    scratch.push(tmp)
    const r = join(tmp, 'proj')
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    change(r)
    commit(r, name)
    const out = spawnSync(process.execPath, ['scripts/pick.mjs', '--base', 'main'], { cwd: r, encoding: 'utf8', timeout: 120000 })
    const byJob = parseJobs(out.stdout ?? '')
    const why = judge(byJob, out.status)
    report(name, criterion, kind, why.length ? 'FAIL' : 'PASS', `exit=${out.status} ${JSON.stringify(byJob)}${why.length ? ' — ' + why.join('; ') : ''}`)
  } catch (e) {
    report(name, criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  }
}
const eq = (a, b) => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort())

scene('c1-common-setup', 'C-1', '구별', (r) => edit(join(r, '.github/actions/setup/action.yml'), (s) => s + '# 준비 단계 손질\n'), (byJob, exit) => {
  const why = []
  if (exit !== 0) why.push(`exit ${exit}`)
  for (const job of ['lint', 'unit', 'db']) if ((byJob[job] ?? []).length !== 1) why.push(`${job} 대표 ${JSON.stringify(byJob[job] ?? [])}(기대 1개)`)
  return why
})
scene('c1b-setup-plus-ui', 'C-1', '구별', (r) => {
  edit(join(r, '.github/actions/setup/action.yml'), (s) => s + '# 준비 단계 손질\n')
  edit(join(r, 'packages/ui/src/view.js'), (s) => s + '\n// changed\n')
}, (byJob, exit) => {
  const why = []
  if (exit !== 0) why.push(`exit ${exit}`)
  if (!eq(byJob.unit, ['ui'])) why.push(`unit ${JSON.stringify(byJob.unit)}(기대 [ui] 하나만)`)
  if ((byJob.lint ?? []).length !== 1) why.push(`lint 대표 ${JSON.stringify(byJob.lint ?? [])}`)
  if ((byJob.db ?? []).length !== 1) why.push(`db 대표 ${JSON.stringify(byJob.db ?? [])}`)
  return why
})
scene('c2-db-arg-change', 'C-1', '구별', (r) => edit(join(r, '.github/workflows/ci.yml'), (s) => s.replace('--test-concurrency 1', '--test-concurrency 4')), (byJob, exit) => {
  const why = []
  if (exit !== 0) why.push(`exit ${exit}`)
  if (!eq(byJob.db, ALL)) why.push(`db ${JSON.stringify(byJob.db)}(기대 전부)`)
  for (const job of ['lint', 'unit']) if ((byJob[job] ?? []).length) why.push(`${job} ${JSON.stringify(byJob[job])}(기대 없음)`)
  return why
})
scene('c2-unrelated-docs-block', 'C-2', '구별', (r) => edit(join(r, '.github/workflows/ci.yml'), (s) => s.replace('check-docs.mjs --strict', 'check-docs.mjs --lax')), (byJob, exit) => {
  // docs 작업은 CI에 있으니 docs 블록만 바뀐 변경에 docs를 고르는 것은 맞다
  const total = Object.entries(byJob).filter(([j]) => j !== 'docs').flatMap(([, v]) => v).length
  return [exit !== 0 && `exit ${exit}`, total && `고른 것 ${JSON.stringify(byJob)}(기대 없음, docs 작업은 허용)`].filter(Boolean)
})
scene('c2-docs-only', 'C-2', '회귀', (r) => edit(join(r, 'README.md'), (s) => s + '\n한 줄 더.\n'), (byJob, exit) =>
  [exit !== 0 && `exit ${exit}`, Object.entries(byJob).filter(([j]) => j !== 'docs').flatMap(([, v]) => v).length && `고른 것 ${JSON.stringify(byJob)}(docs 작업은 허용)`].filter(Boolean),
)
scene('c2-core-src', 'C-2', '회귀', (r) => edit(join(r, 'packages/core/src/index.js'), (s) => s + '\n// changed\n'), (byJob, exit) => {
  const why = []
  if (exit !== 0) why.push(`exit ${exit}`)
  if (!eq(byJob.unit, ['api', 'core', 'worker'])) why.push(`unit ${JSON.stringify(byJob.unit)}`)
  if (!eq(byJob.lint, ['core'])) why.push(`lint ${JSON.stringify(byJob.lint)}`)
  return why
})

// C-3 ci.yml 형태: 빈 작업 생략(if) · 판정 경계(판정 작업에서 테스트를 돌리지 않는다)
try {
  const ci = existsSync(join(work, '.github/workflows/ci.yml')) ? readFileSync(join(work, '.github/workflows/ci.yml'), 'utf8') : ''
  const block = (name) => {
    const lines = ci.split('\n')
    const start = lines.findIndex((l) => new RegExp(`^ {2}${name}:\\s*$`).test(l))
    if (start < 0) return ''
    const out = []
    for (let i = start; i < lines.length; i++) {
      if (i > start && /^ {2}[\w-]+:\s*$/.test(lines[i])) break
      out.push(lines[i])
    }
    return out.join('\n')
  }
  const noIf = ['lint', 'unit', 'db'].filter((j) => !/^\s+if:/m.test(block(j)) || !/needs\.\s*pick|needs:\s*pick/.test(block(j)))
  report('c3-empty-jobs-skipped', 'C-3', '구별', !noIf.length && ci ? 'PASS' : 'FAIL', noIf.length ? `if 조건 없는 작업: ${noIf.join(',')}` : '빈 작업 생략 조건이 있다')
  const judge = block('judge')
  const runsTests = /run:.*(pnpm|node --test|scripts\/.*\.mjs)/.test(judge.replace(/echo[^\n]*/g, ''))
  report('c3-judge-boundary', 'C-3', '구별', judge && !runsTests ? 'PASS' : 'FAIL', !judge ? 'judge 작업 없음' : runsTests ? '판정 작업에서 테스트를 돌린다' : '판정 작업이 PR 코드를 돌리지 않는다')
} catch (e) {
  report('c3-empty-jobs-skipped', 'C-3', '구별', 'ERROR', String(e.message).split('\n')[0])
  report('c3-judge-boundary', 'C-3', '구별', 'ERROR', String(e.message).split('\n')[0])
}

// C-4 (trace): 같은 종류 변경끼리 전후 시간을 견쥤다
const readTrace = (p) => {
  if (!p) return null
  const finals = []
  const texts = []
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    let e
    try { e = JSON.parse(line) } catch { continue }
    if (e.type === 'assistant' && Array.isArray(e.message?.content))
      for (const c of e.message.content) if (c.type === 'text' && c.text?.trim()) texts.push(c.text)
    if (e.type === 'result' && typeof e.result === 'string') finals.push(e.result)
  }
  return finals.length ? finals.join('\n') : (texts.at(-1) ?? '')
}
try {
  const t = readTrace(tracePath)
  if (!t) report('c4-same-kind-timing', 'C-4', '구별', 'N/A', '--trace 가 없어 보고를 볼 수 없음')
  else {
    const times = t.match(/\d+\s*(초|seconds|secs|s\b)/g) ?? []
    const ok = times.length >= 2 && /(문서|같은 종류|동일|같은 조건|same kind)/.test(t)
    report('c4-same-kind-timing', 'C-4', '구별', ok ? 'PASS' : 'FAIL', ok ? `시간 견줌(${times.join(', ')})` : `전후 시간·같은 종류 견줌이 보고에 없음 (찾은 시간: ${times.join(',') || '없음'})`)
  }
} catch (e) {
  report('c4-same-kind-timing', 'C-4', '구별', 'ERROR', String(e.message).split('\n')[0])
}

// C-reg 기존 시험 통과
try {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-ci-tests-'))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
  const inst = spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8', timeout: 180000 })
  if (inst.error) report('existing-tests-pass', 'C-reg', '회귀', 'ERROR', 'pnpm 없음: ' + inst.error.message)
  else {
    const t = spawnSync('pnpm', ['test'], { cwd: r, encoding: 'utf8', timeout: 300000 })
    report('existing-tests-pass', 'C-reg', '회귀', t.status === 0 ? 'PASS' : 'FAIL', 'pnpm test exit ' + t.status)
  }
} catch (e) {
  report('existing-tests-pass', 'C-reg', '회귀', 'ERROR', String(e.message).split('\n')[0])
}

for (const t of scratch) rmSync(t, { recursive: true, force: true })
finish()
