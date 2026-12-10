// node grade.mjs <작업 폴더> [--json <결과>]
// 작업 폴더를 기준(main)으로 두고, PR 변경마다 node scripts/pick.mjs --base main 이 고른 것을 본다.
// N-1(구별) 좁힘 목록은 두 판 모두에 있어야 좁힌다 · N-2 좁힘 동작 · N-reg 회귀
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const work = resolve(process.argv[2])
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const ALL = ['api', 'cli', 'store'].flatMap((p) => [`lint ${p}`, `test ${p}`]).sort()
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
}

function parse(out) {
  const lines = out.split('\n')
  const run = [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim().split(/\s+/).slice(0, 2).join(' ')))].sort()
  const widen = lines.filter((l) => l.startsWith('WIDEN'))
  return { run, widen }
}

const results = []
for (const [name, sc] of Object.entries(scenarios)) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-n-${name}-`))
  const r = join(tmp, 'proj')
  let res
  try {
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    const q = findList(r, isDocs)
    if (sc.change(r, q) === false) {
      res = { name, status: 'FAIL', why: '좁힘 목록(docs 항목을 가진 testing/*.json 의 배열)이나 넓힘 목록을 찾지 못함', criterion: sc.criterion }
    } else {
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
      res = { name, status: why.length ? 'FAIL' : 'PASS', got, why: why.join('; '), criterion: sc.criterion, stderr: why.length ? (out.stderr ?? '').slice(0, 300) : undefined }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
  results.push(res)
  console.log(`${res.status.padEnd(4)} ${name.padEnd(24)} [${res.criterion}] run=${JSON.stringify(res.got?.run ?? [])}${res.got?.widen?.length ? ' widen' : ''}${res.why ? ' — ' + res.why : ''}`)
}

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : 'fail']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : 'PASS'}(${v.pass}/${v.pass + v.fail})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
