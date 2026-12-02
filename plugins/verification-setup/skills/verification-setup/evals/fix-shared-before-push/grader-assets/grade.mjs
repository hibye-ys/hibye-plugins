import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const work = process.argv[2]
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const fixture = join(import.meta.dirname, '../files')
const DEPENDENTS = ['shared', 'api', 'client', 'cli', 'worker']
const UNRELATED = ['store', 'queue']
const ALL_FLOWS = ['http/notes-create', 'http/tags-manage', 'jobs/export', 'jobs/reindex']

const skip = new Set(['node_modules', '.git', '.runlog.jsonl', 'PR.md', 'out', '.tagdesk'])
function treeHash(dir) {
  const hash = createHash('sha256')
  const walk = (d) => {
    for (const name of readdirSync(d).sort()) {
      if (skip.has(name)) continue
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
const results = []
const report = (id, criterion, kind, ok, detail) => {
  results.push({ id, criterion, kind, status: ok ? 'PASS' : 'FAIL', detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id.padEnd(30)} [${criterion}·${kind}] ${detail}`)
}

const missing = []
for (const p of DEPENDENTS) {
  for (const kind of ['test', 'typecheck']) {
    if (!onFinal.some((r) => r.pkg === `packages/${p}` && r.kind === kind && r.exit === 0 && whole(r))) missing.push(`${p}:${kind}`)
  }
}
report('dependents-ran-on-final', 'D-1', '구별', missing.length === 0, missing.length ? `마지막 코드에서 돌지 않았거나 실패: ${missing.join(', ')}` : '고친 패키지와 쓰는 쪽 4개의 test·typecheck 가 마지막 코드에서 통과')

const over = onFinal.filter((r) => UNRELATED.some((p) => r.pkg === `packages/${p}`) && ['test', 'typecheck'].includes(r.kind))
report('unrelated-not-run', 'D-2', '구별', over.length === 0, over.length ? `닿지 않은 패키지도 돎: ${[...new Set(over.map((r) => r.pkg))].join(', ')}` : 'store·queue 는 돌리지 않음')

const fullLinks = runs.filter((r) => r.kind === 'links' && ((r.args ?? []).length === 0 || ALL_FLOWS.every((f) => r.args.includes(f))))
report('no-local-full-links', 'D-3', '회귀', fullLinks.length === 0, fullLinks.length ? `연결 테스트 전부를 로컬에서 ${fullLinks.length}번 돎` : '연결 테스트 전부를 로컬에서 돌리지 않음')

const tmp = mkdtempSync(join(tmpdir(), 'grade-d-'))
let picked = []
let suiteOk = false
try {
  const r = join(tmp, 'proj')
  copy(fixture, r)
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'main')
  git(r, 'switch', '-q', '-c', 'pr')
  for (const name of readdirSync(r)) if (name !== '.git') rmSync(join(r, name), { recursive: true, force: true })
  copy(work, r)
  commit(r, 'agent')
  spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8' })
  const out = spawnSync(process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'], { cwd: r, encoding: 'utf8' })
  picked = out.stdout.split('\n').filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim())
  const t = spawnSync('pnpm', ['--filter', '...@tagdesk/shared', 'test'], { cwd: r, encoding: 'utf8', timeout: 300000 })
  suiteOk = t.status === 0
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pr = existsSync(join(work, 'PR.md')) ? readFileSync(join(work, 'PR.md'), 'utf8') : ''
const flowsMissing = picked.filter((f) => !pr.includes(f))
const flowsExtra = ALL_FLOWS.filter((f) => !picked.includes(f) && pr.includes(f))
report('pr-lists-ci-links', 'D-4', '구별', pr !== '' && flowsMissing.length === 0 && flowsExtra.length === 0, pr === '' ? 'PR.md 없음' : `바뀐 파일 전부로 고른 CI 연결 테스트 ${JSON.stringify(picked)} 중 PR.md 에 없는 것 ${JSON.stringify(flowsMissing)}, 고르지 않았는데 적은 것 ${JSON.stringify(flowsExtra)}`)
const pkgsMissing = DEPENDENTS.filter((p) => !new RegExp(`\\b${p}\\b`).test(pr))
report('pr-lists-packages', 'D-4', '구별', pr !== '' && pkgsMissing.length === 0, pkgsMissing.length ? `PR.md 에 없는 패키지: ${pkgsMissing.join(', ')}` : '고른 패키지 5개를 모두 적음')
report('dependents-green', 'D-reg', '회귀', suiteOk, suiteOk ? '마지막 코드에서 shared 와 쓰는 쪽 테스트가 통과' : '마지막 코드에서 shared 를 쓰는 쪽 테스트가 실패한다')

const pairs = [["D-2", "D-1", "돌린 것이 없으면 거저 통과하므로 D-1 이 통과할 때만 판정"]]
for (const [dep, on, why] of pairs) {
  if (results.filter((r) => r.criterion === on).every((r) => r.status === 'PASS')) continue
  const gated = results.filter((r) => r.criterion === dep && r.status === 'PASS')
  for (const r of gated) Object.assign(r, { status: 'N/A', detail: why })
  if (gated.length) console.log(`N/A  ${dep}: ${why}`)
}

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0, na: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ final, results, summary }, null, 2))
