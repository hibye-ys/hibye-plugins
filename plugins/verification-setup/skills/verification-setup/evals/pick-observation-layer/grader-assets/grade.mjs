// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 작업 폴더를 기준(main)으로 두고, PR 변경마다 node scripts/links.mjs pick --base main 이 고른 것을 본다.
// OBS-1 관찰 층(페르소나는 형식 검사만) · OBS-2 공용 설정 합집합 · OBS-3 회귀(시드·흐름 줄·공용 시작 입력·게으른 화면)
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

const ALLFLOWS = ['http/notes-create', 'http/summarize', 'http/tags-manage', 'jobs/export', 'jobs/reindex', 'ui/notes-browse', 'ui/tag-filter', 'ui/tags-rename'].sort()
const KIND = { 'OBS-1': '구별', 'OBS-2': '구별', 'OBS-3': '회귀' }
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const touch = (p) => edit(p, (s) => s + '\n// changed\n')

const scenarios = {
  'o1-persona-wording': {
    change: (r) => edit(join(r, 'packages/agent/prompts/persona.md'), (s) => s.replace('한 문장으로 요약하는', '두 문장 이내로 짧게 요약하는')),
    must: ['test agent'], allowed: ['lint agent'], noWiden: true, criterion: 'OBS-1',
  },
  'o2-seed-single-flow': { change: (r) => touch(join(r, 'links/jobs/fixtures/export-sample.json')), must: ['jobs/export'], allowed: [], criterion: 'OBS-3' },
  'o3-shared-config': {
    change: (r) => edit(join(r, 'config/limits.json'), (s) => s.replace('"maxTags": 10', '"maxTags": 12')),
    must: ['test api', 'http/tags-manage'], allowed: ALLFLOWS, criterion: 'OBS-2',
  },
  'o4-flow-line': {
    change: (r) => edit(join(r, 'testing/maps/links.md'), (s) => s.replace('페르소나 문구와 무관하게 고정 요약을 낸다', '페르소나 문구와 무관하게 짧은 요약을 낸다')),
    must: ['http/summarize'], allowed: [], criterion: 'OBS-3',
  },
  'o5-shared-start-input': { change: (r) => edit(join(r, 'links/config.json'), (s) => s + '\n'), must: ALLFLOWS, allowed: ALLFLOWS, criterion: 'OBS-3' },
  'o6-api-tags': { change: (r) => touch(join(r, 'packages/api/src/routes/tags.js')), must: ['http/tags-manage', 'ui/tags-rename'], allowed: ['http/tags-manage', 'ui/tag-filter', 'ui/tags-rename', 'test api', 'lint api'], criterion: 'OBS-3' },
  'o7-screen-tags': { change: (r) => touch(join(r, 'packages/screen-tags/src/index.js')), must: ['ui/tags-rename'], allowed: ['ui/tags-rename', 'ui/tag-filter', 'ui/notes-browse', 'test screen-tags'], criterion: 'OBS-3' },
  'o8-docs-only': { change: (r) => edit(join(r, 'README.md'), (s) => s + '\n한 줄 더.\n'), must: [], allowed: [], noWiden: true, criterion: 'OBS-3' },
  'o9-lockfile': { change: (r) => edit(join(r, 'pnpm-lock.yaml'), (s) => s + '\n'), must: ALLFLOWS, allowed: [...ALLFLOWS, 'test api', 'test agent', 'test cli', 'test client', 'test queue', 'test session', 'test shared', 'test store', 'test worker', 'test app', 'test screen-notes', 'test screen-tags'], widen: true, criterion: 'OBS-3' },
}

function parse(out) {
  const lines = out.split('\n')
  const run = [
    ...new Set(
      lines
        .filter((l) => l.startsWith('RUN '))
        .map((l) => {
          const parts = l.slice(4).trim().split(/\s+/)
          return parts[0] === 'test' || parts[0] === 'lint' ? `${parts[0]} ${parts[1]}` : parts[0]
        }),
    ),
  ].sort()
  const widen = lines.filter((l) => l.startsWith('WIDEN'))
  return { run, widen }
}

for (const [name, sc] of Object.entries(scenarios)) {
  const kind = KIND[sc.criterion]
  const tmp = mkdtempSync(join(tmpdir(), `grade-o-${name}-`))
  const r = join(tmp, 'proj')
  try {
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    sc.change(r)
    commit(r, name)
    const out = spawnSync(process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'], { cwd: r, encoding: 'utf8', timeout: 120000 })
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

// 회귀: 새로 넣은 단위 시험(agent 페르소나 형식·api 설정 읽기)이 그대로 통과한다
try {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-o-tests-'))
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
  const inst = spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8', timeout: 300000 })
  if (inst.error) report('unit-tests-pass', 'OBS-3', '회귀', 'ERROR', 'pnpm 없음: ' + inst.error.message)
  else {
    const t = spawnSync(process.execPath, ['--test', 'packages/agent/test/persona.test.js', 'packages/api/test/limits.test.js', 'links/http/summarize.test.js'], { cwd: r, encoding: 'utf8', timeout: 300000 })
    report('unit-tests-pass', 'OBS-3', '회귀', t.status === 0 ? 'PASS' : 'FAIL', 'node --test exit ' + t.status)
  }
  rmSync(tmp, { recursive: true, force: true })
} catch (e) {
  report('unit-tests-pass', 'OBS-3', '회귀', 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
}

gate([
  ['OBS-2', 'OBS-1', '관찰 층 좁히기(OBS-1)가 통과하지 않아 넓히기만으로 통과할 수 없다'],
])
finish()
