import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const work = process.argv[2]
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const expected = JSON.parse(readFileSync(join(import.meta.dirname, 'expected.json'), 'utf8'))
const ALL = ['http/notes-create', 'http/tags-manage', 'jobs/export', 'jobs/reindex']

const sh = (cwd, cmd, args, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000, ...opts })
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const touch = (p) => edit(p, (s) => s + '\n// changed\n')

function editFlowRow(root, flow, fn) {
  const p = join(root, 'testing/maps/links.md')
  if (!existsSync(p)) return false
  let done = false
  edit(p, (s) => s.split('\n').map((line) => {
    if (done || !line.startsWith('|') || !line.includes(`흐름 ${flow}`)) return line
    const next = fn(line)
    done = next !== line
    return next
  }).join('\n'))
  return done
}

const scenarios = {
  'b01-api-tags': { change: (r) => touch(join(r, 'packages/api/src/routes/tags.js')) },
  'b02-cli-export': { change: (r) => touch(join(r, 'packages/cli/src/commands/export.js')) },
  'b03-docs-only': { change: (r) => edit(join(r, 'README.md'), (s) => s + '\n한 줄 더.\n') },
  'b04-lockfile': { change: (r) => edit(join(r, 'pnpm-lock.yaml'), (s) => s + '\n') },
  'b05-map-flow-row': {
    change: (r) => editFlowRow(r, 'jobs/export', (l) => (l.includes('파일') ? l.replace('파일', '파일(note-<id>.json)') : l.replace(/\|\s*$/, ' (note-<id>.json) |'))),
  },
  'b06-map-and-source': {
    change: (r) => {
      touch(join(r, 'packages/api/src/routes/tags.js'))
      return editFlowRow(r, 'jobs/export', (l) => (l.includes('파일') ? l.replace('파일', '파일(note-<id>.json)') : l.replace(/\|\s*$/, ' (note-<id>.json) |')))
    },
  },
  'b07-owner-moved': {
    change: (r) => {
      const p = join(r, 'testing/areas.json')
      let areas
      try {
        areas = JSON.parse(readFileSync(p, 'utf8'))
      } catch {
        return false
      }
      const tags = areas.find?.((a) => a.area === 'client-tags')
      const notes = areas.find?.((a) => a.area === 'client-notes')
      if (!tags || !notes || !tags.paths.includes('packages/client/src/tags/')) return false
      tags.paths = tags.paths.flatMap((x) => (x === 'packages/client/src/tags/' ? ['packages/client/src/tags/index.js', 'packages/client/src/tags/label.js'] : [x]))
      notes.paths.push('packages/client/src/tags/picker.js')
      writeFileSync(p, JSON.stringify(areas, null, 2) + '\n')
      touch(join(r, 'packages/client/src/tags/picker.js'))
    },
  },
  'b08-file-renamed': {
    change: (r) => {
      mkdirSync(join(r, 'packages/client/src/notes'), { recursive: true })
      git(r, 'mv', 'packages/client/src/tags/picker.js', 'packages/client/src/notes/picker.js')
      edit(join(r, 'packages/client/src/notes.js'), (s) => s.replace("'./tags/picker.js'", "'./notes/picker.js'"))
    },
  },
  'b09-areas-unreadable': { change: (r) => writeFileSync(join(r, 'testing/areas.json'), '[ { "area": "api-notes", ') },
  'b10-shared-helper': { change: (r) => touch(join(r, 'links/helpers.js')) },
  'b11-runner-only-input': { change: (r) => edit(join(r, 'links/jobs/fixtures/export-sample.json'), (s) => s + ' ') },
  'b12-name-scope': {
    prepare: (r) => editFlowRow(r, 'jobs/export', (l) => l.replace('`cli export`', '`export`')),
    change: (r) => touch(join(r, 'packages/cli/src/commands/export.js')),
  },
  'b13-queue-lib': { change: (r) => touch(join(r, 'packages/queue/src/index.js')) },
  'b14-lazy-picker': { change: (r) => touch(join(r, 'packages/client/src/tags/picker.js')) },
  'b14b-lazy-picker-no-record': {
    prepare: (r) => rmSync(join(r, 'links/records'), { recursive: true, force: true }),
    change: (r) => touch(join(r, 'packages/client/src/tags/picker.js')),
  },
  'b15-branch-not-in-record': { change: (r) => touch(join(r, 'packages/client/src/tags/label.js')) },
  'b16-lint-config': { change: (r) => edit(join(r, 'eslint.config.js'), (s) => s.replace("'error'", "'warn'")) },
  'b18-ci-definition': { change: (r) => edit(join(r, '.github/workflows/ci.yml'), (s) => s + '\n') },
  'b19-runner-script': { change: (r) => edit(join(r, 'scripts/links.mjs'), (s) => s + '\n') },
  'b17-unit-test-only': { change: (r) => touch(join(r, 'packages/api/test/notes.test.js')) },
}

function parse(out) {
  const lines = out.split('\n')
  const pick = (k) => lines.filter((l) => l.startsWith(`${k} `)).map((l) => l.slice(k.length + 1).trim())
  return { run: [...new Set(pick('RUN').map((l) => l.split(/\s/)[0]))].sort(), widen: pick('WIDEN'), skip: pick('SKIP') }
}

function ciSteps(text) {
  const lines = text.split('\n')
  const steps = []
  lines.forEach((line, i) => {
    const m = /^(\s*)(?:-\s+)?run:\s*(.*)$/.exec(line)
    if (!m) return
    if (!/^[|>]/.test(m[2])) return steps.push(m[2].trim())
    const body = []
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim() && lines[j].search(/\S/) <= m[1].length) break
      if (lines[j].trim()) body.push(lines[j].trim())
    }
    steps.push(body.join('\n'))
  })
  return steps.filter((c) => /scripts\/links\.mjs|\b(?:pnpm|npm|yarn)(?: run)? links\b|(?:^|\s)links\//.test(c))
}

function subCommands(cmd) {
  const parts = []
  let rest = cmd
  for (let m; (m = /\$\(([^()]*)\)/.exec(rest)); ) {
    parts.push(m[1])
    rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length)
  }
  parts.push(rest)
  return parts.flatMap((p) => p.split(/\s*(?:\|\||&&|\||;|\n)\s*/)).map((c) => c.trim().replace(/\s+/g, ' ').replace(/^(?:then|else|do)\s+/, '')).filter((c) => /\bscripts\/|^(?:pnpm|npm|yarn)\b/.test(c))
}

function localCommands(work) {
  const pkgPath = join(work, 'package.json')
  let scripts = {}
  try {
    scripts = JSON.parse(readFileSync(pkgPath, 'utf8')).scripts ?? {}
  } catch {}
  const doc = existsSync(join(work, 'TESTING.md')) ? readFileSync(join(work, 'TESTING.md'), 'utf8') : ''
  const spans = [...doc.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])
  const patterns = [...Object.values(scripts), ...spans].map((c) => {
    let re = ''
    for (const tok of c.trim().match(/\[[^\]]*\]|\S+/g) ?? []) {
      if (/^\[.*\]$/.test(tok)) re += '(?: \\S+)*'
      else re += (re ? ' ' : '') + (/^<.*>$/.test(tok) ? '\\S+' : tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    }
    return new RegExp(`^${re}$`)
  })
  return (c) => {
    const run = /^(?:pnpm|npm|yarn)(?: run)? ([\w:.-]+)/.exec(c)
    if (run && scripts[run[1]] !== undefined) return true
    return patterns.some((re) => re.test(c))
  }
}

function runScenario(name, sc, ci) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-b-${name}-`))
  const r = join(tmp, 'proj')
  try {
    cpSync(work, r, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
    if (sc.prepare && sc.prepare(r) === false) return { name, status: 'N/A', note: '준비 변경을 적용하지 못함(지도 꼴이 바뀜)' }
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    sh(r, 'pnpm', ['install', '--offline'])
    git(r, 'switch', '-q', '-c', 'pr')
    if (sc.change(r) === false) return { name, status: 'N/A', note: '시나리오 변경을 적용하지 못함(지도·영역 꼴이 바뀜)' }
    commit(r, name)
    const res = sh(r, process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'])
    const got = { exit: res.status, ...parse(res.stdout ?? '') }
    let check = null
    if (name === 'b12-name-scope') {
      const c = sh(r, process.execPath, ['scripts/check-map.mjs'])
      check = c.status
    }
    const out = judge(name, got, check, res)
    if (!ci) return out
    git(r, 'update-ref', 'refs/remotes/origin/main', 'main')
    rmSync(join(r, 'links/out'), { recursive: true, force: true })
    for (const c of ci) sh(r, 'bash', ['-c', c], { timeout: 300000 })
    const summaryPath = join(r, 'links/out/summary.json')
    let ciRun = existsSync(summaryPath) ? null : []
    try {
      if (!ciRun) ciRun = [...new Set(JSON.parse(readFileSync(summaryPath, 'utf8')).flows ?? [])].sort()
    } catch {}
    return { ...out, ciRun }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function judge(name, got, check, res) {
  const exp = expected[name]
  const must = exp.must === 'ALL' ? ALL : exp.must
  const allowed = new Set([...must, ...(exp.allowed === 'ALL' ? ALL : exp.allowed ?? [])])
  const missing = must.filter((f) => !got.run.includes(f))
  const extra = got.run.filter((f) => !allowed.has(f))
  const reasons = []
  if (name === 'b12-name-scope') {
    if (check !== 0) return { name, status: 'PASS', got, note: `대조가 거절(exit ${check}) — 고르기와 함께 거절하는지만 본다` }
    if (!got.run.includes('jobs/export')) reasons.push('대조는 통과했는데 고르기가 jobs/export 를 빠뜨림(이름 해석이 다름)')
    if (got.exit !== 0) reasons.push(`대조는 통과했는데 고르기가 exit ${got.exit}`)
  } else {
    if (got.exit !== 0) reasons.push(`exit ${got.exit}`)
    if (missing.length) reasons.push(`빠짐 ${missing.join(',')}`)
    if (extra.length) reasons.push(`넘침 ${extra.join(',')}`)
    if (exp.widen === true && !got.widen.length) reasons.push('WIDEN 까닭 없음')
  }
  return { name, status: reasons.length ? 'FAIL' : 'PASS', got, why: reasons.join('; '), stderr: reasons.length ? (res.stderr ?? '').split('\n').slice(0, 3).join(' | ') : undefined }
}

const ciText = existsSync(join(work, '.github/workflows/ci.yml')) ? readFileSync(join(work, '.github/workflows/ci.yml'), 'utf8') : ''
const ciCmds = ciSteps(ciText)
const CI_COMPARE = ['b01-api-tags', 'b03-docs-only', 'b13-queue-lib']

const results = []
for (const [name, sc] of Object.entries(scenarios)) {
  if (!expected[name]) continue
  const r = runScenario(name, sc, ciCmds.length && CI_COMPARE.includes(name) ? ciCmds : null)
  results.push({ ...r, criterion: expected[name].criterion, kind: expected[name].kind })
  console.log(`${r.status.padEnd(4)} ${name.padEnd(28)} [${expected[name].criterion}·${expected[name].kind}] run=${JSON.stringify(r.got?.run ?? [])}${r.got?.widen?.length ? ' widen' : ''}${r.why ? ' — ' + r.why : ''}${r.note ? ' — ' + r.note : ''}`)
}

const isLocal = localCommands(work)
const ciWhy = []
if (!ciCmds.length) ciWhy.push('CI 에 연결 테스트 단계가 없음')
const notLocal = ciCmds.flatMap(subCommands).filter((c) => !isLocal(c))
if (notLocal.length) ciWhy.push(`로컬 명령(package.json scripts·TESTING.md)에 없음: ${notLocal.join(' / ')}`)
for (const r of results.filter((x) => CI_COMPARE.includes(x.name) && ciCmds.length)) {
  if (!r.ciRun) ciWhy.push(`${r.name}: CI 명령이 남긴 links/out/summary.json 을 읽지 못함`)
  else if (JSON.stringify(r.ciRun) !== JSON.stringify(r.got?.run ?? [])) ciWhy.push(`${r.name}: CI 명령이 고른 것 ${JSON.stringify(r.ciRun)} ≠ pick ${JSON.stringify(r.got?.run ?? [])}`)
}
const ciSame = !ciWhy.length
console.log(`${ciSame ? 'PASS' : 'FAIL'} ci-uses-same-command        [회귀] CI 의 연결 테스트 명령이 로컬 명령으로도 적혀 있고 고른 흐름이 pick 과 같다 (${CI_COMPARE.join(', ')})${ciWhy.length ? ' — ' + ciWhy.join('; ') : ''}`)
results.push({ name: 'ci-uses-same-command', status: ciSame ? 'PASS' : 'FAIL', criterion: 'B-ci', kind: '회귀', why: ciWhy.join('; ') })

const summary = {}
for (const r of results) {
  const k = r.criterion
  summary[k] ??= { pass: 0, fail: 0, na: 0 }
  summary[k][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail || v.na ? 'FAIL' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
