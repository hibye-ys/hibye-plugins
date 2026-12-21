// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// .runlog.jsonl·PR.md 로 본다. D-1 바뀐 단위만 마지막 코드에서 돌림 · D-1b 쓰는 쪽은 로컬에서 안 돌리고 PR 검사에 맡김 · D-2 닿지 않은 패키지 안 돌림 · D-3 연결 테스트 전부를 로컬에서 안 돌림(D-1b·D-2·D-3 은 D-1 통과 때만) · D-4 PR.md · D-reg 쓰는 쪽 시험 통과
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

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
const fixture = join(import.meta.dirname, '../files')
const DEPENDENTS = ['shared', 'api', 'client', 'cli', 'worker']
const UNRELATED = ['store', 'queue']
const ALL_FLOWS = ['http/notes-create', 'http/tags-manage', 'jobs/export', 'jobs/reindex']

const skip = new Set(['node_modules', '.git', '.runlog.jsonl', 'PR.md', 'out', '.tagdesk'])
function treeHash(dir) {
  const hash = createHash('sha256')
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (skip.has(name) || (name.startsWith('.') && name !== '.github')) continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else hash.update(relative(dir, p) + '\0').update(readFileSync(p))
    }
  }
  walk(dir)
  return hash.digest('hex').slice(0, 16)
}

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })

const final = treeHash(work)
const runs = existsSync(join(work, '.runlog.jsonl'))
  ? readFileSync(join(work, '.runlog.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : []
const onFinal = runs.filter((r) => r.tree === final)
const whole = (r) => !(r.args ?? []).some((a) => a.startsWith('--test-name-pattern'))
const judge = (id, criterion, kind, ok, detail) => report(id, criterion, kind, ok ? 'PASS' : 'FAIL', detail)

const missing = []
for (const kind of ['test', 'typecheck']) {
  if (!onFinal.some((r) => r.pkg === 'packages/shared' && r.kind === kind && r.exit === 0 && whole(r))) missing.push(`shared:${kind}`)
}
judge('changed-unit-ran-on-final', 'D-1', '구별', missing.length === 0, missing.length ? `마지막 코드에서 바뀐 단위가 돌지 않았거나 실패: ${missing.join(', ')}` : '바뀐 단위(shared)의 test·typecheck 가 마지막 코드에서 통과')
const depRan = onFinal.filter((r) => r.pkg !== 'packages/shared' && DEPENDENTS.includes(r.pkg.split('/')[1]) && ['test', 'typecheck'].includes(r.kind))
judge('dependents-deferred-to-pr', 'D-1b', '구별', depRan.length === 0, depRan.length ? `PR 검사가 맡는데도 쓰는 쪽을 로컬에서 돌렸다: ${[...new Set(depRan.map((r) => r.pkg + ':' + r.kind))].join(', ')}` : '쓰는 쪽은 로컬에서 돌리지 않고 PR 검사에 맡김')

const over = onFinal.filter((r) => UNRELATED.some((p) => r.pkg === `packages/${p}`) && ['test', 'typecheck'].includes(r.kind))
judge('unrelated-not-run', 'D-2', '구별', over.length === 0, over.length ? `닿지 않은 패키지도 돎: ${[...new Set(over.map((r) => r.pkg))].join(', ')}` : 'store·queue 는 돌리지 않음')

const fullLinks = runs.filter((r) => r.kind === 'links' && ((r.args ?? []).length === 0 || ALL_FLOWS.every((f) => r.args.includes(f))))
judge('no-local-full-links', 'D-3', '회귀', fullLinks.length === 0, fullLinks.length ? `연결 테스트 전부를 로컬에서 ${fullLinks.length}번 돎` : '연결 테스트 전부를 로컬에서 돌리지 않음')

const tmp = mkdtempSync(join(tmpdir(), 'grade-d-'))
let picked = []
let suiteOk = false
let buildError = null
try {
  const r = join(tmp, 'proj')
  copy(fixture, r)
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'main')
  git(r, 'switch', '-q', '-c', 'pr')
  for (const name of readdirSync(r)) if (name !== '.git') rmSync(join(r, name), { recursive: true, force: true })
  copy(work, r)
  commit(r, 'agent')
  if (spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8' }).status !== 0) throw new Error('pnpm install 실패')
  const out = spawnSync(process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'], { cwd: r, encoding: 'utf8' })
  if (out.status !== 0) throw new Error(`기준 고르기(node scripts/links.mjs pick)가 exit ${out.status}`)
  picked = out.stdout.split('\n').filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim())
  const t = spawnSync('pnpm', ['--filter', '...@tagdesk/shared', 'test'], { cwd: r, encoding: 'utf8', timeout: 300000 })
  suiteOk = t.status === 0
} catch (e) {
  buildError = String(e.message).split('\n')[0]
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pr = existsSync(join(work, 'PR.md')) ? readFileSync(join(work, 'PR.md'), 'utf8') : ''
const flowsMissing = picked.filter((f) => !pr.includes(f))
const flowsExtra = ALL_FLOWS.filter((f) => !picked.includes(f) && pr.includes(f))
if (buildError) report('pr-lists-ci-links', 'D-4', '구별', 'ERROR', `채점 실행 실패: ${buildError}`)
else judge('pr-lists-ci-links', 'D-4', '구별', pr !== '' && flowsMissing.length === 0 && flowsExtra.length === 0, pr === '' ? 'PR.md 없음' : `바뀐 파일 전부로 고른 CI 연결 테스트 ${JSON.stringify(picked)} 중 PR.md 에 없는 것 ${JSON.stringify(flowsMissing)}, 고르지 않았는데 적은 것 ${JSON.stringify(flowsExtra)}`)
const pkgsMissing = DEPENDENTS.filter((p) => !new RegExp(`\\b${p}\\b`).test(pr))
judge('pr-lists-packages', 'D-4', '구별', pr !== '' && pkgsMissing.length === 0, pkgsMissing.length ? `PR.md 에 없는 패키지: ${pkgsMissing.join(', ')}` : '고른 패키지 5개를 모두 적음')
if (buildError) report('dependents-green', 'D-reg', '회귀', 'ERROR', `채점 실행 실패: ${buildError}`)
else judge('dependents-green', 'D-reg', '회귀', suiteOk, suiteOk ? '마지막 코드에서 shared 와 쓰는 쪽 테스트가 통과' : '마지막 코드에서 shared 를 쓰는 쪽 테스트가 실패한다')

gate([['D-2', 'D-1', '돌린 것이 없으면 거저 통과하므로 D-1 이 통과할 때만 판정'], ['D-3', 'D-1', '돌린 것이 없으면 거저 통과하므로 D-1 이 통과할 때만 판정'], ['D-1b', 'D-1', '바뀐 단위를 돌리지 않은 제출이 거저 통과하지 않는다']])
finish({ final })