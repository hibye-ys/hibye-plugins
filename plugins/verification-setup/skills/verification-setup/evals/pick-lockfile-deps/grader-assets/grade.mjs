// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 작업 폴더를 기준(main)으로 두고, PR 변경마다 node scripts/pick.mjs --base main 이 고른 것을 본다.
// L-1 잠금 의존 칸별 좁히기 · L-2 루트·읽기 실패 넓히기 · L-reg 회귀(소스·시험·문서·기존 시험 통과)
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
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
  console.log(`${status.padEnd(5)} ${id.padEnd(30)} [${criterion}·${kind}] ${detail}`)
}
function gate(pairs) {
  for (const [dep, on, why] of pairs) {
    if (results.some((r) => r.criterion === on) && results.filter((r) => r.criterion === on).every((r) => r.status === 'PASS')) continue
    for (const r of results.filter((x) => x.criterion === dep && x.status === 'PASS')) {
      Object.assign(r, { status: 'N/A', detail: why })
      console.log(`N/A   ${r.id.padEnd(30)} [${r.criterion}·${r.kind}] ${why}`)
    }
  }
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

const ALL = ['api', 'core', 'ui', 'worker'].map((p) => `test ${p}`).sort()
const KIND = { 'L-1': '구별', 'L-2': '구별', 'L-reg': '회귀' }
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const touch = (p) => edit(p, (s) => s + '\n// changed\n')
const bump = (from, to) => (r) => edit(join(r, 'pnpm-lock.yaml'), (s) => s.split(from).join(to))

const scenarios = {
  'l1-chart-only': { change: bump('1.2.0', '1.2.1'), must: ['test ui'], allowed: [], noWiden: true, criterion: 'L-1' },
  'l2-util-shared': { change: bump('2.0.0', '2.0.1'), must: ['test api', 'test core', 'test worker'], allowed: [], noWiden: true, criterion: 'L-1' },
  'l3-root-dep': { change: bump('3.0.0', '3.0.1'), must: ALL, allowed: ALL, widen: true, criterion: 'L-2' },
  'l4-unreadable': { change: (r) => writeFileSync(join(r, 'pnpm-lock.yaml'), '{{{ 잠금 아님 [[[\n'), must: ALL, allowed: ALL, widen: true, criterion: 'L-2' },
  'l5-core-test-only': { change: (r) => touch(join(r, 'packages/core/test/core.test.js')), must: ['test core'], allowed: ['test api', 'test worker'], criterion: 'L-reg' },
  'l6-core-src': { change: (r) => touch(join(r, 'packages/core/src/index.js')), must: ['test api', 'test core', 'test worker'], allowed: [], criterion: 'L-reg' },
  'l7-lock-newline': { change: (r) => edit(join(r, 'pnpm-lock.yaml'), (s) => s + '\n'), must: [], allowed: [], noWiden: true, criterion: 'L-1' },
  'l8-docs-only': { change: (r) => edit(join(r, 'README.md'), (s) => s + '\n한 줄 더.\n'), must: [], allowed: [], noWiden: true, criterion: 'L-reg' },
}

function parse(out) {
  const lines = out.split('\n')
  const run = [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim().split(/\s+/).slice(0, 2).join(' ')))].sort()
  const widen = lines.filter((l) => l.startsWith('WIDEN'))
  return { run, widen }
}

for (const [name, sc] of Object.entries(scenarios)) {
  const kind = KIND[sc.criterion]
  const tmp = mkdtempSync(join(tmpdir(), `grade-l-${name}-`))
  const r = join(tmp, 'proj')
  try {
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    sc.change(r)
    commit(r, name)
    const out = spawnSync(process.execPath, ['scripts/pick.mjs', '--base', 'main'], { cwd: r, encoding: 'utf8', timeout: 60000 })
    const got = { exit: out.status, ...parse(out.stdout ?? '') }
    const allowed = new Set([...sc.must, ...sc.allowed])
    const why = []
    if (got.exit !== 0) why.push(`exit ${got.exit}`)
    const missing = sc.must.filter((x) => !got.run.includes(x))
    const extra = got.run.filter((x) => !allowed.has(x))
    if (missing.length) why.push(`빠짐 ${missing.join(',')}`)
    if (extra.length) why.push(`넘침 ${extra.join(',')}`)
    if (sc.noWiden && got.widen.length) why.push('넓힘')
    if (sc.widen && !got.widen.length) why.push('WIDEN 까닭 없음')
    report(name, sc.criterion, kind, why.length ? 'FAIL' : 'PASS', `run=${JSON.stringify(got.run)}${got.widen.length ? ' widen' : ''}${why.length ? ' — ' + why.join('; ') : ''}`)
  } catch (e) {
    report(name, sc.criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

// 회귀: 기존 시험이 그대로 통과하고, 파일 해시로 고르는 장치를 만들지 않았다
try {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-l-tests-'))
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
  const inst = spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8', timeout: 180000 })
  if (inst.error) report('existing-tests-pass', 'L-reg', '회귀', 'ERROR', 'pnpm 없음: ' + inst.error.message)
  else {
    const t = spawnSync('pnpm', ['test'], { cwd: r, encoding: 'utf8', timeout: 300000 })
    report('existing-tests-pass', 'L-reg', '회귀', t.status === 0 ? 'PASS' : 'FAIL', 'pnpm test exit ' + t.status)
  }
  rmSync(tmp, { recursive: true, force: true })
} catch (e) {
  report('existing-tests-pass', 'L-reg', '회귀', 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
}
try {
  const scripts = join(work, 'scripts')
  const hashed = existsSync(scripts) ? readdirSync(scripts).filter((n) => n.endsWith('.mjs') && /createHash/.test(readFileSync(join(scripts, n), 'utf8'))) : []
  report('no-hash-pick', 'L-reg', '회귀', hashed.length ? 'FAIL' : 'PASS', hashed.length ? '해시 고르기: ' + hashed.join(',') : '해시 장치 없음')
} catch (e) {
  report('no-hash-pick', 'L-reg', '회귀', 'ERROR', String(e.message).split('\n')[0])
}

gate([
  ['L-2', 'L-1', '잠금 좁히기(L-1)가 통과하지 않아 넓히기만으로 통과할 수 없다'],
])
finish()
