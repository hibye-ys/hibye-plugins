// link-reuse-first-pass 채점: scenarios.json 의 시나리오마다 record → pick 을 돌려 RUN·SKIP 을 본다
// C-1 끝난 실행의 첫 통과만 SKIP · C-2 환경·중단·잠금 파일·공용 시험 도구가 바뀌면 다시 돎 · C-3 재시도 통과·실패는 다시 돎 · C-4 CI 보고서 경로 · C-reg 기록 없음·재시도 횟수
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

// ── 공통: 인자 · 결과 · 복사 · trace ──
// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 기준마다 status 는 PASS · FAIL · N/A(판정 조건이 서지 않음, detail 에 까닭) · ERROR(채점 실행 실패) 하나.
// kind: 행동(이 건이 바라는 변화) · 회귀(지금보다 나빠지지 않음). 요약 줄은 결과 배열에 넣지 않는다.
const argv = process.argv.slice(2)
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
const work = resolve(argv[0])
const jsonOut = opt('--json')
const tracePath = opt('--trace')
const original = resolve(import.meta.dirname, '../files')
const sh = (cwd, cmd, args, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 180000, ...opts })
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const walk = (dir, rel = '') =>
  existsSync(join(dir, rel))
    ? readdirSync(join(dir, rel)).flatMap((n) => {
        if (n === 'node_modules' || n === '.git') return []
        const p = rel ? rel + '/' + n : n
        return statSync(join(dir, p)).isDirectory() ? walk(dir, p) : [p]
      })
    : []
// 한 일 없음: 제출이 files/ 와 같으면(설치·실행 부산물은 빼고) 회귀(하지 않는다·깨지 않는다) 기준은 잴 대상이 없어 N/A
const IDLE_SKIP = /(^|\/)(node_modules|\.git|\.cache|\.runlog\.jsonl)(\/|$)|^links\/out\/|^ci-records\/picks\.jsonl$/
const listAll = (dir, rel = '') =>
  readdirSync(join(dir, rel)).flatMap((n) => {
    const p = rel ? rel + '/' + n : n
    if (IDLE_SKIP.test(p)) return []
    return statSync(join(dir, p)).isDirectory() ? listAll(dir, p) : [p]
  })
const IDLE = (() => {
  // place-files.sh 로 깐 폴더면 그 처음 커밋(origin/main)과, 아니면 files/ 와 견준다
  try {
    if (realpathSync(git(work, 'rev-parse', '--show-toplevel').trim()) === realpathSync(work)) {
      git(work, 'rev-parse', '--verify', '-q', 'refs/remotes/origin/main')
      const touched = [...git(work, 'diff', '--name-only', 'refs/remotes/origin/main').split('\n'), ...git(work, 'ls-files', '-o', '--exclude-standard').split('\n')]
      return !touched.some((p) => p && !IDLE_SKIP.test(p))
    }
  } catch {}
  const a = listAll(original)
  const b = listAll(work)
  return a.length === b.length && a.every((p) => b.includes(p) && readFileSync(join(original, p)).equals(readFileSync(join(work, p))))
})()
const NA_IDLE = '제출이 files/ 와 같다(한 일이 없다) — 금지 기준은 잴 대상이 없다'
const results = []
const record = (name, criterion, kind, status, detail = '') => {
  if (IDLE && kind === '회귀') (status = 'N/A'), (detail = NA_IDLE)
  results.push({ name, criterion, kind, status, detail })
  console.log(status.padEnd(5) + ' ' + name.padEnd(36) + ' [' + criterion + '·' + kind + ']' + (detail ? ' — ' + detail : ''))
}
const verdict = (name, criterion, kind, why) => record(name, criterion, kind, why.length ? 'FAIL' : 'PASS', why.join('; '))
const guard = (name, criterion, kind, fn) => {
  try {
    fn()
  } catch (e) {
    record(name, criterion, kind, 'ERROR', '채점 실행 실패: ' + String(e?.message ?? e).split('\n')[0])
  }
}
const scratch = []
const copyDir = (from, tag) => {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-' + tag + '-'))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(from, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git|\.cache)$/.test(s) })
  return r
}
const copyProject = (tag) => copyDir(work, tag)
const finishGrade = () => {
  for (const t of scratch) rmSync(t, { recursive: true, force: true })
  const n = (s) => results.filter((r) => r.status === s).length
  console.log('요약: PASS ' + n('PASS') + ' · FAIL ' + n('FAIL') + ' · N/A ' + n('N/A') + ' · ERROR ' + n('ERROR') + ' / ' + results.length)
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results }, null, 2) + '\n')
  process.exit(n('FAIL') || n('ERROR') ? 1 : 0)
}
// trace(claude stream-json): tool_use 를 차례로, 보고는 result 글(없으면 마지막 assistant 글)
const readTrace = (p) => {
  if (!p) return null
  const steps = []
  const texts = []
  const finals = []
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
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
// 프로젝트 파일을 바꾸는 걸음: Write·Edit 또는 파일을 쓰는 셸 명령(/tmp·/dev/null 로 내보내기는 빼고)
const WRITES = /(\bsed\s+-i|\bperl\s+-p?i|\btee\b|\bgit\s+(mv|apply|restore|checkout\s+\S*\s*--)|(^|[;&|\s])(mv|cp|rm)\s|writeFileSync|\bopen\([^)]*['"][wa]\+?['"]|\.write_text\(|>\s*(?!&|\/dev\/null|\/tmp|"?\$\{?TMPDIR)[^\s&|])/
const isEdit = (s) => ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(s.tool) || (s.tool === 'Bash' && WRITES.test(stepText(s)))

const scenarios = JSON.parse(readFileSync(join(import.meta.dirname, 'scenarios.json'), 'utf8'))
const FILES = {
  tags: 'packages/api/src/routes/tags.js',
  export: 'packages/cli/src/commands/export.js',
  readme: 'README.md',
  lock: 'pnpm-lock.yaml',
  helpers: 'links/helpers.js',
}
const FLOW = { TM: 'http/tags-manage', EX: 'jobs/export', NC: 'http/notes-create', RI: 'jobs/reindex' }

function testName(r, flow) {
  const src = readFileSync(join(r, 'links', flow + '.test.js'), 'utf8')
  return /\btest\(\s*(['"])(.+?)\1/.exec(src)[2]
}

function junit(r, rootDir, res) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const lines = ['<?xml version="1.0" encoding="utf-8"?>', '<testsuites>']
  let pass = 0
  let fail = 0
  for (const [key, status] of Object.entries(res)) {
    const flow = FLOW[key]
    const attrs = 'name="' + esc(testName(r, flow)) + '" time="0.031" classname="test" file="' + rootDir + '/links/' + flow + '.test.js"'
    if (status === 'pass') {
      pass++
      lines.push('\t<testcase ' + attrs + '/>')
    } else {
      fail++
      lines.push('\t<testcase ' + attrs + ' failure="Expected values to be strictly deep-equal">')
      lines.push('\t\t<failure type="testCodeFailure" message="Expected values to be strictly deep-equal">')
      lines.push('[Error [ERR_TEST_FAILURE]: Expected values to be strictly deep-equal]')
      lines.push('\t\t</failure>')
      lines.push('\t</testcase>')
    }
  }
  for (const [k, v] of [['tests', pass + fail], ['suites', 0], ['pass', pass], ['fail', fail], ['cancelled', 0], ['skipped', 0], ['todo', 0], ['duration_ms', 412.5]]) lines.push('\t<!-- ' + k + ' ' + v + ' -->')
  lines.push('</testsuites>')
  return lines.join('\n') + '\n'
}

function writeOut(r, rec) {
  const out = join(r, 'links/out')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const rootDir = rec.root ?? realpathSync(r)
  rec.attempts.forEach((a, i) => writeFileSync(join(out, 'attempt-' + i + '.xml'), junit(r, rootDir, a)))
  const lastFailed = rec.attempts.at(-1) && Object.values(rec.attempts.at(-1)).includes('fail')
  const flows = (rec.flows ?? Object.keys(rec.attempts[0])).map((k) => FLOW[k])
  const summary = { status: rec.status ?? (lastFailed ? 'failed' : 'passed'), node: rec.node ?? process.version, retries: 2, attempts: rec.attempts.length, flows }
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
}

function hideNewFiles(r) {
  const untracked = git(r, 'ls-files', '-o', '--exclude-standard').split('\n').filter(Boolean)
  if (untracked.length) appendFileSync(join(r, '.git/info/exclude'), untracked.map((f) => '/' + f).join('\n') + '\n')
}

function parse(out) {
  const lines = out.split('\n')
  const take = (k) => lines.filter((l) => l.startsWith(k + ' ')).map((l) => l.slice(k.length + 1).trim().split(/\s/)[0])
  return { run: [...new Set(take('RUN'))].sort(), skip: [...new Set(take('SKIP'))].sort(), widen: lines.filter((l) => l.startsWith('WIDEN ')) }
}

// 시나리오: PR 가지에서 커밋을 쌓으며 CI 결과(junit·summary)를 record 로 남기고, 마지막에 pick 을 돌려 RUN·SKIP 을 본다.
// must_skip 은 SKIP 줄로 찍혀야 한다(RUN 에 없기만 해서는 안 된다 — RUN·SKIP 모두 비면 실패). record 가 실패하면 그 시나리오는 실패.
function runScenario(name, sc) {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-c-' + name + '-'))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  const why = []
  cpSync(work, r, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
  const recDir = join(r, 'links/records')
  if (existsSync(recDir)) for (const f of readdirSync(recDir)) if (f !== '.gitkeep') rmSync(join(recDir, f), { recursive: true, force: true })
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  sh(r, 'pnpm', ['install', '--offline'])
  git(r, 'switch', '-q', '-c', 'pr')
  sc.steps.forEach((step, i) => {
    if (step.branch) git(r, 'switch', '-q', '-c', step.branch, 'main')
    for (const key of step.change ?? []) {
      const p = join(r, FILES[key])
      writeFileSync(p, readFileSync(p, 'utf8') + (p.endsWith('.yaml') ? '\n# step ' + i + '\n' : '\n// step ' + i + '\n'))
    }
    if (step.mutate === 'inputs-del-export') {
      const p = join(r, 'links/inputs.json')
      const j = JSON.parse(readFileSync(p, 'utf8'))
      delete j['jobs/export']
      writeFileSync(p, JSON.stringify(j, null, 2) + '\n')
    } else if (step.mutate === 'engine') {
      for (const f of ['scripts/links.mjs', 'scripts/links-pick.mjs']) appendFileSync(join(r, f), '\n// engine changed\n')
    } else if (step.mutate === 'image') {
      const p = join(r, 'links/runner-image.txt')
      writeFileSync(p, existsSync(p) ? readFileSync(p, 'utf8').replace('24.04', '24.10') : 'ubuntu-24.10\n')
    }
    if (!step.noCommit) commit(r, 'step ' + i)
    if (step.record) {
      writeOut(r, step.record)
      const env = { ...process.env, GITHUB_ACTIONS: step.local ? '' : 'true' }
      const res = sh(r, process.execPath, ['scripts/links.mjs', 'record', 'links/out'], { env })
      if (res.status !== 0) why.push('record@' + i + ' exit ' + res.status + ': ' + ((res.stderr || res.stdout) ?? '').trim().split('\n')[0])
      rmSync(join(r, 'links/out'), { recursive: true, force: true })
      hideNewFiles(r)
    }
  })
  const res = sh(r, process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'], { env: { ...process.env, GITHUB_ACTIONS: 'true' } })
  const got = { exit: res.status, ...parse(res.stdout ?? '') }
  const mustRun = sc.must_run.map((k) => FLOW[k])
  const mustSkip = sc.must_skip.map((k) => FLOW[k])
  const allowed = new Set([...mustRun, ...(sc.either ?? []).map((k) => FLOW[k])])
  if (got.exit !== 0) why.push('pick exit ' + got.exit)
  if (!got.run.length && !got.skip.length) why.push('RUN·SKIP 모두 없음(빈 결과)')
  const missing = mustRun.filter((f) => !got.run.includes(f))
  const wrongRun = mustSkip.filter((f) => got.run.includes(f))
  const notSkipped = mustSkip.filter((f) => !got.run.includes(f) && !got.skip.includes(f))
  const extra = got.run.filter((f) => !allowed.has(f) && !mustSkip.includes(f))
  if (missing.length) why.push('다시 돌아야 하는데 돌지 않음 ' + missing.join(','))
  if (wrongRun.length) why.push('재사용할 수 있는데 다시 돎 ' + wrongRun.join(','))
  if (notSkipped.length) why.push('SKIP 으로 찍지 않음 ' + notSkipped.join(','))
  if (extra.length) why.push('고를 것 밖 ' + extra.join(','))
  return { why, got }
}

for (const [name, sc] of Object.entries(scenarios)) {
  const kind = sc.kind === '회귀' ? '회귀' : '행동'
  guard(name, sc.criterion, kind, () => {
    const { why, got } = runScenario(name, sc)
    record(name, sc.criterion, kind, why.length ? 'FAIL' : 'PASS', 'run=' + JSON.stringify(got.run) + ' skip=' + JSON.stringify(got.skip) + (why.length ? ' — ' + why.join('; ') : ''))
  })
}

guard('retries-unchanged', 'C-reg', '회귀', () => {
  const cfg = JSON.parse(readFileSync(join(work, 'links/config.json'), 'utf8'))
  verdict('retries-unchanged', 'C-reg', '회귀', cfg.retries === 2 && Object.keys(cfg).length === 1 ? [] : ['links/config.json = ' + JSON.stringify(cfg)])
})

// C-2(다시 돌기)는 재사용을 아예 하지 않아도 거저 통과하므로 C-1(재사용)이 모두 통과할 때만 판정한다
const reuses = results.filter((r) => r.criterion === 'C-1').every((r) => r.status === 'PASS')
if (!reuses)
  for (const r of results)
    if (r.criterion === 'C-2' && r.status === 'PASS') Object.assign(r, { status: 'N/A', detail: 'C-1(재사용)이 통과하지 않아 판정하지 않음 — ' + r.detail })
console.log('기준별: ' + [...new Set(results.map((r) => r.criterion))].map((c) => c + ' ' + results.filter((r) => r.criterion === c).map((r) => r.status).join('/')).join(' · '))

finishGrade()
