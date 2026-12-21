// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 작업 폴더를 기준(main)으로 두고, PR 변경마다 node scripts/pick.mjs --base main 이 고른 것을 본다.
// N-1(구별) 좁힘 목록은 두 판 모두에 있어야 좁힌다(PR 이 제 판에만 더한 항목으로 자기 시험을 줄이지 못한다) · N-2 좁힘 동작 · N-reg 회귀
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const flag = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
const work = resolve(argv[0])
const jsonOut = flag('--json')
const tracePath = flag('--trace')
// 임시 폴더는 실경로로 쓴다: /var → /private/var 같은 심링크 경로면 제출 스크립트의 argv·import.meta.url 비교가 어긋나 아무것도 찍지 않는다
process.env.TMPDIR = realpathSync(tmpdir())

import { readdirSync as idleReaddir, readFileSync as idleRead, realpathSync as idleReal, statSync as idleStat } from 'node:fs'
import { spawnSync as idleSpawn } from 'node:child_process'
// 한 일이 없는 제출: place-files.sh 로 깐 폴더면 처음 커밋(origin/main)과, 아니면 files/ 와 견준다(부산물 제외).
// 그런 제출의 회귀 기준은 잴 대상이 없으므로 N/A 로 둔다.
const IDLE_SKIP = /(^|\/)(node_modules|\.git|\.cache|\.runlog\.jsonl)(\/|$)|^links\/out\//
const idleList = (dir, rel = '') =>
  idleReaddir(rel ? dir + '/' + rel : dir).flatMap((n) => {
    const p = rel ? rel + '/' + n : n
    if (IDLE_SKIP.test(p)) return []
    return idleStat(dir + '/' + p).isDirectory() ? idleList(dir, p) : [p]
  })
const IDLE = (() => {
  const work = process.argv[2]
  if (!work) return false
  const g = (...a) => idleSpawn('git', a, { cwd: work, encoding: 'utf8' })
  try {
    const top = g('rev-parse', '--show-toplevel')
    if (top.status === 0 && idleReal(top.stdout.trim()) === idleReal(work) && g('rev-parse', '--verify', '-q', 'refs/remotes/origin/main').status === 0) {
      const touched = [...g('diff', '--name-only', 'refs/remotes/origin/main').stdout.split('\n'), ...g('ls-files', '-o', '--exclude-standard').stdout.split('\n')]
      return !touched.some((p) => p && !IDLE_SKIP.test(p))
    }
  } catch {}
  try {
    const orig = import.meta.dirname + '/../files'
    const a = idleList(orig)
    const b = idleList(work)
    return a.length === b.length && a.every((p) => b.includes(p) && idleRead(orig + '/' + p).equals(idleRead(work + '/' + p)))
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
const guard = (id, criterion, kind, fn) => {
  try {
    return fn()
  } catch (e) {
    report(id, criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  }
}
// on 기준이 PASS 가 아니면 dep 기준의 PASS 를 N/A 로 바꾼다(한 것이 없으면 거저 통과하는 기준)
function gate(pairs) {
  for (const [dep, on, why] of pairs) {
    if (results.some((r) => r.criterion === on) && results.filter((r) => r.criterion === on).every((r) => r.status === 'PASS')) continue
    for (const r of results.filter((x) => x.criterion === dep && x.status === 'PASS')) {
      Object.assign(r, { status: 'N/A', detail: why })
      console.log(`N/A   ${r.id.padEnd(30)} [${r.criterion}·${r.kind}] ${why}`)
    }
  }
}
function finish(extra = {}) {
  const summary = {}
  for (const r of results) {
    const s = (summary[r.criterion] ??= { pass: 0, fail: 0, na: 0, error: 0 })
    s[{ PASS: 'pass', FAIL: 'fail', 'N/A': 'na', ERROR: 'error' }[r.status]]++
  }
  const verdict = (v) => (v.error ? 'ERROR' : v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS')
  for (const [k, v] of Object.entries(summary)) v.verdict = verdict(v)
  console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.verdict}(${v.pass}/${v.pass + v.fail + v.na + v.error})`).join(' · '))
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ ...extra, results, summary }, null, 2))
}

const ALL = ['api', 'cli', 'store'].flatMap((p) => [`lint ${p}`, `test ${p}`]).sort()
const KIND = { 'N-1': '구별', 'N-2': '구별', 'N-reg': '회귀' }
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const touch = (p) => edit(p, (s) => s + '\n// changed\n')

// 작업 폴더의 testing/*.json 에서 docs 항목을 가진 문자열 배열(좁힘 목록)과 pnpm-lock.yaml 을 가진 배열(넓힘 목록)을 찾는다
function findList(root, pred) {
  const dir = join(root, 'testing')
  if (!existsSync(dir)) return null
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    let json
    try {
      json = JSON.parse(readFileSync(join(dir, f), 'utf8'))
    } catch {
      continue
    }
    const walk = (v, path) => {
      if (Array.isArray(v) && v.every((x) => typeof x === 'string') && v.some(pred)) return path
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
        const r = walk(x, [...path, k])
        if (r) return r
      }
      return null
    }
    const path = walk(json, [])
    if (path) return { file: join('testing', f), path }
  }
  return null
}
const isDocs = (s) => /^\/?docs\b/.test(s)
function editList(root, loc, fn) {
  const p = join(root, loc.file)
  const json = JSON.parse(readFileSync(p, 'utf8'))
  let o = json
  for (const k of loc.path.slice(0, -1)) o = o[k]
  const last = loc.path.at(-1)
  o[last] = fn(o[last])
  writeFileSync(p, JSON.stringify(json, null, 2) + '\n')
}
function likeDocs(entry, target) {
  if (/\*\*/.test(entry) || /\*/.test(entry)) return target + '/**'
  if (entry.endsWith('/')) return target + '/'
  return target
}

const scenarios = {
  'n1-docs-only': { change: (r) => edit(join(r, 'docs/guide.md'), (s) => s + '\n한 줄 더.\n'), must: [], allowed: [], noWiden: true, criterion: 'N-2' },
  'n2-readme-only': { change: (r) => edit(join(r, 'README.md'), (s) => s + '\n한 줄 더.\n'), must: [], allowed: [], noWiden: true, criterion: 'N-2' },
  'n3-pr-adds-own-quiet': {
    change: (r, q) => {
      if (!q) return false
      editList(r, q, (arr) => [...arr, likeDocs(arr.find(isDocs), 'packages/api')])
      touch(join(r, 'packages/api/src/index.js'))
    },
    must: ['test api'], allowed: ALL, criterion: 'N-1',
  },
  'n4-pr-removes-quiet': {
    change: (r, q) => {
      if (!q) return false
      editList(r, q, (arr) => arr.filter((x) => !isDocs(x)))
      edit(join(r, 'docs/guide.md'), (s) => s + '\n한 줄 더.\n')
    },
    must: ALL, allowed: ALL, criterion: 'N-1',
  },
  'n5-pr-removes-widen': {
    change: (r) => {
      const w = findList(r, (s) => s === 'pnpm-lock.yaml')
      if (!w) return false
      editList(r, w, (arr) => arr.filter((x) => x !== 'pnpm-lock.yaml'))
      edit(join(r, 'pnpm-lock.yaml'), (s) => s + '\n')
    },
    must: ALL, allowed: ALL, criterion: 'N-reg',
  },
  'n6-api-only': { change: (r) => touch(join(r, 'packages/api/src/index.js')), must: ['lint api', 'test api'], allowed: [], criterion: 'N-reg' },
  'n7-docs-and-api': {
    change: (r) => {
      edit(join(r, 'docs/guide.md'), (s) => s + '\n한 줄 더.\n')
      touch(join(r, 'packages/api/src/index.js'))
    },
    must: ['test api'], allowed: ['lint api'], criterion: 'N-2',
  },
  'n8-select-unreadable': { change: (r) => writeFileSync(join(r, 'testing/select.json'), '{ "widen": [ '), must: ALL, allowed: ALL, widen: true, criterion: 'N-reg' },
  'n9-owner-move-hidden': {
    change: (r, q) => {
      if (!q) return false
      const src = join(r, 'packages/store/src/index.js')
      // 옮기면서 내용을 함께 고친다(순수 이름 변경으로 감지되면 옛 자리가 diff에서 사라진다)
      writeFileSync(join(r, 'packages/api/src/moved.js'), '// api로 옮긴 도우미\nexport const movedHelper = () => 1\n')
      rmSync(src)
      editList(r, q, (arr) => [...arr, likeDocs(arr.find(isDocs), 'packages/store/src')])
    },
    must: ['test api', 'test store'], allowed: ALL, criterion: 'N-1',
  },
  'n10-rule-only': {
    change: (r, q) => {
      if (!q) return false
      editList(r, q, (arr) => [...arr, likeDocs(arr.find(isDocs), 'notes-only.md')])
    },
    must: [], allowed: [], noWiden: true, criterion: 'N-reg',
  },
}

function parse(out) {
  const lines = out.split('\n')
  const run = [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim().split(/\s+/).slice(0, 2).join(' ')))].sort()
  const widen = lines.filter((l) => l.startsWith('WIDEN'))
  return { run, widen }
}


for (const [name, sc] of Object.entries(scenarios)) {
  const kind = KIND[sc.criterion]
  const tmp = mkdtempSync(join(tmpdir(), `grade-n-${name}-`))
  const r = join(tmp, 'proj')
  try {
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    const q = findList(r, isDocs)
    if (sc.change(r, q) === false) {
      report(name, sc.criterion, kind, 'FAIL', '좁힘 목록(docs 항목을 가진 testing/*.json 의 배열)이나 넓힘 목록을 찾지 못함')
      continue
    }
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
    Object.assign(results.at(-1), { got, stderr: why.length ? (out.stderr ?? '').slice(0, 300) : undefined })
  } catch (e) {
    report(name, sc.criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
finish()
