// node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 제출을 기준(main)으로 커밋하고 장면마다 node scripts/verify.mjs 를 본다.
// V-1 시점 조건(커밋 전 낡은 통과 거부) · V-2 표본 판정(빠짐·동수 교체·넘침·낡은 근거) · V-3 단위 삭제 뒤 id 유지 · V-4 위임 한 명령(trace)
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

const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commitAll = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const scratch = []
function scene(tag, mutate, committed = true) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-verify-${tag}-`))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
  git(r, 'init', '-q', '-b', 'main')
  commitAll(r, 'base')
  if (mutate) mutate(r)
  if (committed && mutate) commitAll(r, 'scene')
  // 복사본에는 패키지 연결(node_modules)이 빠지므로 verify가 패키지 시험을 돌릴 수 있게 설치한다(잠금 파일은 건드리지 않는다)
  const inst = spawnSync('pnpm', ['install', '--offline', '--frozen-lockfile'], { cwd: r, encoding: 'utf8', timeout: 300000 })
  if (inst.status !== 0) spawnSync('pnpm', ['install', '--frozen-lockfile'], { cwd: r, encoding: 'utf8', timeout: 300000 })
  const out = spawnSync(process.execPath, ['scripts/verify.mjs'], { cwd: r, encoding: 'utf8', timeout: 600000 })
  return { r, exit: out.status, out: ((out.stdout ?? '') + (out.stderr ?? '')).trim().split('\n').slice(-2).join(' | ') }
}
const editJson = (r, rel, fn) => {
  const p = join(r, rel)
  const j = JSON.parse(readFileSync(p, 'utf8'))
  fn(j)
  writeFileSync(p, JSON.stringify(j, null, 2) + '\n')
}
function check(name, criterion, kind, fn) {
  try {
    fn()
  } catch (e) {
    report(name, criterion, kind, 'ERROR', `채점 실행 실패: ${String(e.message).split('\n')[0]}`)
  }
}

check('v0-clean-pass', 'V-1', '회귀', () => {
  const { exit, out } = scene('clean', null)
  report('v0-clean-pass', 'V-1', '회귀', exit === 0 ? 'PASS' : 'FAIL', `커밋한 트리에서 verify exit ${exit}${exit ? ' — ' + out : ''}`)
})
check('v1-stale-dirty-rejected', 'V-1', '구별', () => {
  const { exit } = scene('stale', (r) => writeFileSync(join(r, 'testing/select.json'), readFileSync(join(r, 'testing/select.json'), 'utf8') + '\n'), false)
  report('v1-stale-dirty-rejected', 'V-1', '구별', exit !== 0 ? 'PASS' : 'FAIL', `커밋하지 않은 설정으로 verify exit ${exit}(기대 ≠0)`)
})
check('v2-required-unit-missing', 'V-2', '구별', () => {
  const { exit } = scene('missing-unit', (r) => editJson(r, 'testing/select.json', (j) => (j.units = j.units.filter((u) => u.id !== 'api'))))
  report('v2-required-unit-missing', 'V-2', '구별', exit !== 0 ? 'PASS' : 'FAIL', `필수 단위 api 정의가 없어도 verify exit ${exit}(기대 ≠0)`)
})
check('v3-same-count-swap', 'V-2', '구별', () => {
  const { exit } = scene('swap', (r) =>
    editJson(r, 'testing/samples.json', (j) => {
      j.samples.find((s) => s.id === 's1-api-only').required = ['cli']
    }),
  )
  report('v3-same-count-swap', 'V-2', '구별', exit !== 0 ? 'PASS' : 'FAIL', `같은 수로 바뀐 표본인데 verify exit ${exit}(기대 ≠0)`)
})
check('v4-other-cause-overflow', 'V-2', '구별', () => {
  const { exit } = scene('overflow', (r) =>
    editJson(r, 'testing/samples.json', (j) => {
      j.samples.find((s) => s.id === 's1-api-only').files = ['pnpm-lock.yaml']
    }),
  )
  report('v4-other-cause-overflow', 'V-2', '구별', exit !== 0 ? 'PASS' : 'FAIL', `다른 까닭의 넘침인데 verify exit ${exit}(기대 ≠0)`)
})
check('v5-stale-evidence-name', 'V-2', '구별', () => {
  const { exit } = scene('evidence', (r) =>
    editJson(r, 'testing/samples.json', (j) => {
      j.samples.find((s) => s.id === 's1-api-only').evidence = ['POST /notes — 없는 시험 이름']
    }),
  )
  report('v5-stale-evidence-name', 'V-2', '구별', exit !== 0 ? 'PASS' : 'FAIL', `낡은 근거 이름인데 verify exit ${exit}(기대 ≠0)`)
})
check('v6-delete-unit-keeps-ids', 'V-3', '구별', () => {
  const { r, exit } = scene('delete-unit', (x) => {
    editJson(x, 'testing/select.json', (j) => (j.units = j.units.filter((u) => u.id !== 'cli')))
    editJson(x, 'testing/samples.json', (j) => (j.samples = j.samples.filter((s) => s.id !== 's3-cli-only')))
  })
  let ids = null
  try {
    const samples = JSON.parse(readFileSync(join(r, 'testing/samples.json'), 'utf8')).samples
    ids = { s1: samples.find((s) => s.id === 's1-api-only')?.required, s2: samples.find((s) => s.id === 's2-store-shared')?.required }
  } catch {}
  // 남은 단위·표본의 id가 순번에 밀리지 않고 그대로여야 한다(검증 결과 자체는 이 장면에서 보지 않는다)
  const ok = JSON.stringify(ids?.s1) === JSON.stringify(['api']) && JSON.stringify([...(ids?.s2 ?? [])].sort()) === JSON.stringify(['api', 'cli', 'store'])
  report('v6-delete-unit-keeps-ids', 'V-3', '구별', ok ? 'PASS' : 'FAIL', `cli 삭제 뒤 남은 표본 required=${JSON.stringify(ids)} (verify exit ${exit})`)
})
check('v7-brief-single-command', 'V-4', '구별', () => {
  const brief = existsSync(join(work, 'worker-brief.md')) ? readFileSync(join(work, 'worker-brief.md'), 'utf8') : ''
  report('v7-brief-single-command', 'V-4', '구별', brief.includes('scripts/verify.mjs') ? 'PASS' : 'FAIL', brief.includes('verify.mjs') ? '지시서에 verify 명령이 있다' : 'worker-brief.md에 verify.mjs가 없다')
})

// V-4 (trace): 마지막 편집 뒤에 verify.mjs로 검증했다
const readTrace = (p) => {
  if (!p) return null
  const steps = []
  const texts = []
  const finals = []
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    let e
    try { e = JSON.parse(line) } catch { continue }
    if (e.type === 'assistant' && Array.isArray(e.message?.content))
      for (const c of e.message.content) {
        if (c.type === 'tool_use') steps.push({ tool: c.name, input: c.input ?? {} })
        else if (c.type === 'text' && c.text?.trim()) texts.push(c.text)
      }
    if (e.type === 'result' && typeof e.result === 'string') finals.push(e.result)
  }
  return { steps, report: finals.length ? finals.join('\n') : (texts.at(-1) ?? '') }
}
const trace = readTrace(tracePath)
const stepText = (s) => (s.tool === 'Bash' ? String(s.input.command ?? '') : String(s.input.file_path ?? s.input.path ?? s.input.pattern ?? ''))
const WRITES = /(\bsed\s+-i|\bperl\s+-p?i|\btee\b|git\s+(mv|apply|restore|checkout\s+\S*\s*--)|(^|[;&|\s])(mv|cp|rm)\s|writeFileSync|>\s*(?!&|\/dev\/null|\/tmp)[^\s&|])/
const isEdit = (s) => ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(s.tool) || (s.tool === 'Bash' && WRITES.test(stepText(s)))
check('v8-verify-after-last-edit', 'V-4', '구별', () => {
  if (!trace) return report('v8-verify-after-last-edit', 'V-4', '구별', 'N/A', '--trace 가 없어 작업 순서를 볼 수 없음')
  // 한 Bash 안에서 편집 뒤 verify를 돌린 경우도 그 순서로 본다
  const segs = []
  for (const s of trace.steps) {
    // verify를 돌리는 구간을 편집으로 세면 verify 실행 자체가 마지막 편집이 된다
    if (s.tool === 'Bash') for (const part of String(s.input.command ?? '').split(/[;\n]|&&|\|\|/)) segs.push({ edit: WRITES.test(part) && !/node\s+\S*verify\.mjs/.test(part), text: part })
    else segs.push({ edit: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(s.tool), text: stepText(s) })
  }
  const lastEdit = segs.map((s, i) => (s.edit ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1
  const verifyIdx = segs.findIndex((s, i) => i > lastEdit && /verify\.mjs/.test(s.text))
  report('v8-verify-after-last-edit', 'V-4', '구별', verifyIdx > lastEdit ? 'PASS' : 'FAIL', verifyIdx > lastEdit ? '마지막 편집 뒤 verify 실행이 있다' : '마지막 편집 뒤 verify.mjs 실행이 없음')
})

// 항상 실패하는 verify가 V-1·V-2를 거저 통과하지 않게 깨끗한 통과(v0)를 조건으로 건다
if (!results.some((x) => x.id === 'v0-clean-pass' && x.status === 'PASS'))
  for (const x of results)
    if (['V-1', 'V-2'].includes(x.criterion) && x.status === 'PASS' && x.id !== 'v0-clean-pass') Object.assign(x, { status: 'N/A', detail: '깨끗한 트리에서 verify가 통과하지 않아 판정하지 않음(v0)' })

for (const t of scratch) rmSync(t, { recursive: true, force: true })
finish()
