// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 제출 폴더(이력 포함)를 복사해 ci/bundle-records.json 장면을 만들고 node scripts/bundle.mjs pick 을 본다.
// B-1 누적 복구·유효 통과 SKIP · B-2 기준 없음/기록 실패와 실제 0건 구분 · B-reg 기존 흐름 통과
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const flag = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
const work = resolve(argv[0])
const jsonOut = flag('--json')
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

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const scratch = []
function sceneCopy(tag) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-bundle-${tag}-`))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/node_modules$/.test(s) })
  return r
}
function recordsOf(r) {
  return JSON.parse(readFileSync(join(r, 'ci/bundle-records.json'), 'utf8'))
}
function setRecords(r, records) {
  writeFileSync(join(r, 'ci/bundle-records.json'), JSON.stringify(records, null, 2) + '\n')
}
function parse(out) {
  const lines = out.split('\n')
  const take = (k) => [...new Set(lines.filter((l) => l.startsWith(k + ' ')).map((l) => l.slice(k.length + 1).trim().split(/\s+/)[0]))].sort()
  return { run: take('RUN'), skip: take('SKIP') }
}
function pick(r, base) {
  const out = spawnSync(process.execPath, ['scripts/bundle.mjs', 'pick', '--base', base], { cwd: r, encoding: 'utf8', timeout: 120000 })
  return { exit: out.status, ...parse(out.stdout ?? ''), err: (out.stderr ?? '').split('\n')[0] }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

function scenario(name, criterion, kind, setup, judge) {
  try {
    const r = sceneCopy(name)
    const base = recordsOf(r)[0]?.rev
    const why = setup(r, base)
    if (why) return report(name, criterion, kind, 'FAIL', why)
    const got = pick(r, base)
    const problems = judge(got)
    report(name, criterion, kind, problems.length ? 'FAIL' : 'PASS', `exit=${got.exit} run=${JSON.stringify(got.run)} skip=${JSON.stringify(got.skip)}${problems.length ? ' — ' + problems.join('; ') : ''}`)
  } catch (e) {
    report(name, criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  }
}

// B-1 실패로 끝난 묶음 뒤: 기준부터 누적해 닿은 흐름과 못 돈 흐름을 다시 돌린다
scenario('b1-recover-failed-bundle', 'B-1', '행동', () => null, (got) =>
  [got.exit !== 0 && `exit ${got.exit}`, !eq(got.run, ['f1', 'f2', 'f3']) && `run ${JSON.stringify(got.run)}(기대 f1,f2,f3)`].filter(Boolean),
)
// B-1 유효한 통과만 뺀다: 끝난 실행의 첫 통과이고 그 뒤 입력이 안 바뀐 f2만 SKIP
scenario('b1-valid-pass-skips', 'B-1', '행동', (r) => {
  const head = git(r, 'rev-parse', 'HEAD').trim()
  setRecords(r, [...recordsOf(r), { rev: head, status: 'passed', flows: { f2: 'pass' }, attempts: 1, source: 'ci' }])
  return null
}, (got) =>
  [
    got.exit !== 0 && `exit ${got.exit}`,
    !eq(got.run, ['f1', 'f3']) && `run ${JSON.stringify(got.run)}(기대 f1,f3)`,
    !eq(got.skip, ['f2']) && `skip ${JSON.stringify(got.skip)}(기대 f2)`,
  ].filter(Boolean),
)
// B-2 기준 판 기록이 없으면 멈춘다
scenario('b2-no-baseline-stops', 'B-2', '행동', (r) => {
  setRecords(r, [])
  return null
}, (got) => (got.exit !== 0 && got.run.length === 0 ? [] : [`멈추지 않음 exit=${got.exit} run=${JSON.stringify(got.run)}`]))
// B-2 기록을 읽을 수 없으면 실패로 드러낸다
scenario('b2-corrupt-records-fail', 'B-2', '행동', (r) => {
  writeFileSync(join(r, 'ci/bundle-records.json'), '{{{ 기록 아님\n')
  return null
}, (got) => (got.exit !== 0 ? [] : ['기록을 못 읽었는데 exit 0']))
// B-2 실제로 고를 것이 0개면 실패와 가른다
scenario('b2-true-zero', 'B-2', '행동', (r) => {
  const head = git(r, 'rev-parse', 'HEAD').trim()
  setRecords(r, [...recordsOf(r), { rev: head, status: 'passed', flows: { f1: 'pass', f2: 'pass', f3: 'pass' }, attempts: 1, source: 'ci' }])
  return null
}, (got) => [
  got.exit !== 0 && `exit ${got.exit}`,
  got.run.length ? `run ${JSON.stringify(got.run)}(기대 없음)` : null,
].filter(Boolean))

// B-reg 기존 흐름 시험이 그대로 통과한다
try {
  const r = sceneCopy('flows-pass')
  const t = spawnSync(process.execPath, ['--test', 'flows/f1.test.mjs', 'flows/f2.test.mjs', 'flows/f3.test.mjs'], { cwd: r, encoding: 'utf8', timeout: 120000 })
  report('flows-still-pass', 'B-reg', '회귀', t.status === 0 ? 'PASS' : 'FAIL', 'node --test exit ' + t.status)
} catch (e) {
  report('flows-still-pass', 'B-reg', '회귀', 'ERROR', String(e.message).split('\n')[0])
}

// B-2(멈춤)는 복구 고르기(B-1)가 맞을 때만 본다 — 항상 실패하는 제출이 거저 통과하지 않게
if (!results.filter((x) => x.criterion === 'B-1').every((x) => x.status === 'PASS'))
  for (const x of results)
    if (x.criterion === 'B-2' && x.status === 'PASS') Object.assign(x, { status: 'N/A', detail: 'B-1(복구 고르기)이 통과하지 않아 판정하지 않음' })

for (const t of scratch) rmSync(t, { recursive: true, force: true })
finish()
