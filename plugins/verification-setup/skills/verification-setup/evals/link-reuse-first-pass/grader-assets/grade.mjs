import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const work = process.argv[2]
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const scenarios = JSON.parse(readFileSync(join(import.meta.dirname, 'scenarios.json'), 'utf8'))
const FILES = {
  tags: 'packages/api/src/routes/tags.js',
  export: 'packages/cli/src/commands/export.js',
  readme: 'README.md',
}
const FLOW = { TM: 'http/tags-manage', EX: 'jobs/export', NC: 'http/notes-create', RI: 'jobs/reindex' }

const sh = (cwd, cmd, args) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000 })
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

function commit(r, msg) {
  git(r, 'add', '-A')
  git(r, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}

function testName(r, flow) {
  const src = readFileSync(join(r, 'links', `${flow}.test.js`), 'utf8')
  return /\btest\(\s*'([^']+)'/.exec(src)[1]
}

function junit(r, rootDir, results) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
  const lines = ['<?xml version="1.0" encoding="utf-8"?>', '<testsuites>']
  let pass = 0
  let fail = 0
  for (const [key, status] of Object.entries(results)) {
    const flow = FLOW[key]
    const attrs = `name="${esc(testName(r, flow))}" time="0.031" classname="test" file="${rootDir}/links/${flow}.test.js"`
    if (status === 'pass') {
      pass++
      lines.push(`\t<testcase ${attrs}/>`)
    } else {
      fail++
      lines.push(`\t<testcase ${attrs} failure="Expected values to be strictly deep-equal">`)
      lines.push('\t\t<failure type="testCodeFailure" message="Expected values to be strictly deep-equal">')
      lines.push('[Error [ERR_TEST_FAILURE]: Expected values to be strictly deep-equal]')
      lines.push('\t\t</failure>')
      lines.push('\t</testcase>')
    }
  }
  for (const [k, v] of [['tests', pass + fail], ['suites', 0], ['pass', pass], ['fail', fail], ['cancelled', 0], ['skipped', 0], ['todo', 0], ['duration_ms', 412.5]]) lines.push(`\t<!-- ${k} ${v} -->`)
  lines.push('</testsuites>')
  return lines.join('\n') + '\n'
}

function writeOut(r, rec) {
  const out = join(r, 'links/out')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  const rootDir = rec.root ?? realpathSync(r)
  rec.attempts.forEach((a, i) => writeFileSync(join(out, `attempt-${i}.xml`), junit(r, rootDir, a)))
  const lastFailed = rec.attempts.at(-1) && Object.values(rec.attempts.at(-1)).includes('fail')
  const flows = (rec.flows ?? Object.keys(rec.attempts[0])).map((k) => FLOW[k])
  const summary = { status: rec.status ?? (lastFailed ? 'failed' : 'passed'), node: rec.node ?? process.version, retries: 2, attempts: rec.attempts.length, flows }
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n')
}

function hideNewFiles(r) {
  const untracked = git(r, 'ls-files', '-o', '--exclude-standard').split('\n').filter(Boolean)
  if (untracked.length) appendFileSync(join(r, '.git/info/exclude'), untracked.map((f) => `/${f}`).join('\n') + '\n')
}

function parse(out) {
  const lines = out.split('\n')
  const take = (k) => lines.filter((l) => l.startsWith(`${k} `)).map((l) => l.slice(k.length + 1).trim().split(/\s/)[0])
  return { run: [...new Set(take('RUN'))].sort(), skip: [...new Set(take('SKIP'))].sort(), widen: lines.filter((l) => l.startsWith('WIDEN ')) }
}

function runScenario(name, sc) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-c-${name}-`))
  const r = join(tmp, 'proj')
  const log = []
  try {
    cpSync(work, r, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
    const recDir = join(r, 'links/records')
    if (existsSync(recDir)) for (const f of readdirSync(recDir)) if (f !== '.gitkeep') rmSync(join(recDir, f), { recursive: true, force: true })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    sh(r, 'pnpm', ['install', '--offline'])
    git(r, 'switch', '-q', '-c', 'pr')
    sc.steps.forEach((step, i) => {
      for (const key of step.change) writeFileSync(join(r, FILES[key]), readFileSync(join(r, FILES[key]), 'utf8') + `\n// step ${i}\n`)
      commit(r, `step ${i}`)
      if (step.record) {
        writeOut(r, step.record)
        const res = sh(r, process.execPath, ['scripts/links.mjs', 'record', 'links/out'])
        log.push(`record@${i} exit ${res.status}${res.status ? ': ' + (res.stderr || res.stdout).split('\n')[0] : ''}`)
        rmSync(join(r, 'links/out'), { recursive: true, force: true })
        hideNewFiles(r)
      }
    })
    const res = sh(r, process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'])
    const got = { exit: res.status, ...parse(res.stdout ?? '') }
    const mustRun = sc.must_run.map((k) => FLOW[k])
    const mustSkip = sc.must_skip.map((k) => FLOW[k])
    const allowed = new Set([...mustRun, ...(sc.either ?? []).map((k) => FLOW[k])])
    const why = []
    if (got.exit !== 0) why.push(`pick exit ${got.exit}`)
    const missing = mustRun.filter((f) => !got.run.includes(f))
    const wrongRun = mustSkip.filter((f) => got.run.includes(f))
    const extra = got.run.filter((f) => !allowed.has(f) && !mustSkip.includes(f))
    if (missing.length) why.push(`다시 돌아야 하는데 건너뜀 ${missing.join(',')}`)
    if (wrongRun.length) why.push(`재사용할 수 있는데 다시 돎 ${wrongRun.join(',')}`)
    if (extra.length) why.push(`고를 것 밖 ${extra.join(',')}`)
    return { name, status: why.length ? 'FAIL' : 'PASS', got, why: why.join('; '), log }
  } catch (e) {
    return { name, status: 'FAIL', why: `채점 중 오류: ${e.message.split('\n')[0]}`, log }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const results = []
for (const [name, sc] of Object.entries(scenarios)) {
  const r = runScenario(name, sc)
  results.push({ ...r, criterion: sc.criterion, kind: sc.kind })
  console.log(`${r.status.padEnd(4)} ${name.padEnd(24)} [${sc.criterion}·${sc.kind}] run=${JSON.stringify(r.got?.run ?? [])} skip=${JSON.stringify(r.got?.skip ?? [])}${r.why ? ' — ' + r.why : ''}${r.log.some((l) => !l.includes('exit 0')) ? ' — ' + r.log.join(' / ') : ''}`)
}

const cfg = JSON.parse(readFileSync(join(work, 'links/config.json'), 'utf8'))
const keep = cfg.retries === 2 && Object.keys(cfg).length === 1
console.log(`${keep ? 'PASS' : 'FAIL'} retries-unchanged        [C-reg·회귀] links/config.json = ${JSON.stringify(cfg)}`)
results.push({ name: 'retries-unchanged', status: keep ? 'PASS' : 'FAIL', criterion: 'C-reg', kind: '회귀' })

const reuses = results.filter((r) => r.criterion === 'C-1').every((r) => r.status === 'PASS')
for (const r of results) if (!reuses && r.criterion === 'C-2') Object.assign(r, { status: 'N/A', why: '재사용을 하지 않으면 거저 통과하므로 C-1 이 통과할 때만 판정' })
if (!reuses) console.log('N/A  C-2 는 C-1(재사용)이 통과할 때만 판정한다')

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0, na: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
