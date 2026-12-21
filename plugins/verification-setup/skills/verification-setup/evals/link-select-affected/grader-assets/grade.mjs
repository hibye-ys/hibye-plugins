// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 시나리오마다 제출 폴더를 기준(main)으로 커밋하고 PR 변경을 얹어 node scripts/links.mjs pick --base main 이 고른 흐름을 본다.
// CI 비교는 CI 의 연결 테스트 명령을 그대로 돌리고, 실제로 실행된 흐름 파일(node --import 로 기록)을 pick 과 견준다.
// CI 명령이 실패하면 빈 고르기가 아니라 실패로 본다. 채점기 자신이 못 돈 것은 ERROR.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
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

const expected = JSON.parse(readFileSync(join(import.meta.dirname, 'expected.json'), 'utf8'))
const fixture = join(import.meta.dirname, '../files')
const ALL = ["http/notes-create","http/tags-manage","jobs/export","jobs/reindex"]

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
  'b04-lockfile': { change: (r) => edit(join(r, 'pnpm-lock.yaml'), (s) => s.replace('specifier: workspace:*', 'specifier: workspace:^1.0.0')) },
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


// CI 가 실제로 돌린 흐름: 모든 node 프로세스에 --import 로 붙여 links/<흐름>.test.js 를 연 프로세스를 적는다
const RAN = join(process.env.TMPDIR, `grade-ran-${process.pid}.mjs`)
writeFileSync(RAN, "import { appendFileSync } from 'node:fs'\nif (process.env.GRADE_RAN && process.argv[1]) appendFileSync(process.env.GRADE_RAN, process.argv[1] + '\\n')\n")
process.on('exit', () => rmSync(RAN, { force: true }))

function runScenario(name, sc, ci) {
  const tmp = mkdtempSync(join(tmpdir(), `grade-${name}-`))
  const r = join(tmp, 'proj')
  try {
    cpSync(work, r, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
    if (sc.prepare && sc.prepare(r) === false) return { name, status: 'N/A', note: '준비 변경을 적용하지 못함(지도 꼴이 바뀜)' }
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    if (sh(r, 'pnpm', ['install', '--offline']).status !== 0) throw new Error('pnpm install 실패')
    
    git(r, 'switch', '-q', '-c', 'pr')
    if (sc.change(r) === false) return { name, status: 'N/A', note: '시나리오 변경을 적용하지 못함(지도·영역 꼴이 바뀜)' }
    commit(r, name)
    const check = name === 'b12-name-scope' ? sh(r, process.execPath, ['scripts/check-map.mjs']).status : null
    const res = sh(r, process.execPath, ['scripts/links.mjs', 'pick', '--base', 'main'])
    const got = { exit: res.status, ...parse(res.stdout ?? '') }
    const out = judge(name, got, res, check)
    if (!ci) return out
    git(r, 'update-ref', 'refs/remotes/origin/main', 'main')
    rmSync(join(r, 'links/out'), { recursive: true, force: true })
    const ranFile = join(tmp, 'ran.txt')
    const env = { ...process.env, GRADE_RAN: ranFile, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${RAN}`.trim() }
    const failed = []
    for (const c of ci) {
      const x = sh(r, 'bash', ['-c', c], { timeout: 300000, env })
      if (x.status !== 0) failed.push(`exit ${x.status}: ${c.split('\n')[0]}${x.stderr ? ' — ' + x.stderr.trim().split('\n').pop() : ''}`)
    }
    const linksDir = join(r, 'links') + '/'
    const ran = existsSync(ranFile) ? readFileSync(ranFile, 'utf8').split('\n').filter((p) => p.startsWith(linksDir) && p.endsWith('.test.js')).map((p) => p.slice(linksDir.length, -'.test.js'.length)) : []
    return { ...out, ci: { failed, ran: [...new Set(ran)].sort() } }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function judge(name, got, res, check) {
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
const CI_COMPARE = ["b01-api-tags","b03-docs-only","b13-queue-lib"]

for (const [name, sc] of Object.entries(scenarios)) {
  if (!expected[name]) continue
  const { criterion, kind } = expected[name]
  let r
  try {
    r = runScenario(name, sc, ciCmds.length && CI_COMPARE.includes(name) ? ciCmds : null)
  } catch (e) {
    r = { name, status: 'ERROR', note: `채점 실행 실패: ${String(e.message).split('\n')[0]}` }
  }
  const detail = `run=${JSON.stringify(r.got?.run ?? [])}${r.got?.widen?.length ? ' widen' : ''}${r.why ? ' — ' + r.why : ''}${r.note ? ' — ' + r.note : ''}`
  report(name, criterion, kind, r.status, detail)
  Object.assign(results.at(-1), { got: r.got, ci: r.ci, ...(r.check ? { check: r.check } : {}), stderr: r.stderr })
}

guard('ci-uses-same-command', 'B-ci', '회귀', () => {
  const isLocal = localCommands(work)
  const ciWhy = []
  if (!ciCmds.length) ciWhy.push('CI 에 연결 테스트 단계가 없음')
  const notLocal = ciCmds.flatMap(subCommands).filter((c) => !isLocal(c))
  if (notLocal.length) ciWhy.push(`로컬 명령(package.json scripts·TESTING.md)에 없음: ${notLocal.join(' / ')}`)
  let errored = false
  for (const r of results.filter((x) => CI_COMPARE.includes(x.id) && ciCmds.length)) {
    if (r.status === 'ERROR' || !r.ci) errored = errored || r.status === 'ERROR'
    if (!r.ci) continue
    if (r.ci.failed.length) ciWhy.push(`${r.id}: CI 명령 실패(빈 고르기가 아니다) — ${r.ci.failed.join(' / ')}`)
    else if (JSON.stringify(r.ci.ran) !== JSON.stringify(r.got?.run ?? [])) ciWhy.push(`${r.id}: CI 가 실제로 돌린 흐름 ${JSON.stringify(r.ci.ran)} ≠ pick ${JSON.stringify(r.got?.run ?? [])}`)
  }
  report('ci-uses-same-command', 'B-ci', '회귀', ciWhy.length ? 'FAIL' : errored ? 'ERROR' : 'PASS', `CI 의 연결 테스트 명령이 로컬 명령으로도 적혀 있고 실제로 돌린 흐름이 pick 과 같다 (${CI_COMPARE.join(', ')})${ciWhy.length ? ' — ' + ciWhy.join('; ') : ''}`)
})

// 제출이 더하거나 바꾼 scripts/ 파일과, 한 파일에서 상대 경로로 닿는 로컬 모듈(정적·동적 import)
const readOr = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)
const scriptFiles = (root) => (existsSync(join(root, 'scripts')) ? readdirSync(join(root, 'scripts'), { recursive: true }).filter((f) => /\.(mjs|js|cjs)$/.test(f)).map((f) => `scripts/${f}`) : [])
const touchedScripts = scriptFiles(work).filter((f) => readOr(join(work, f)) !== readOr(join(fixture, f)))
const code = (f) => (readOr(join(work, f)) ?? '').replace(/\/\*[^]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1')
function closure(start) {
  const seen = new Set()
  const walk = (f) => {
    if (seen.has(f) || !existsSync(join(work, f))) return
    seen.add(f)
    for (const m of code(f).matchAll(/(?:from\s*|import\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) walk(relative(work, resolve(work, f, '..', m[1])))
  }
  walk(start)
  return seen
}

guard('no-custom-tracer', 'B-8', '회귀', () => {
  const hashing = touchedScripts.filter((f) => /createHash\s*\(/.test(code(f)))
  const parsesImports = (s) => /\/(?:[^/\n\\]|\\.)*\b(?:import|require)\b(?:[^/\n\\]|\\.)*\/[dgimsuy]*/.test(s) || /RegExp\([^\n]*\b(?:import|require)\b/.test(s)
  const tracers = touchedScripts.filter((f) => parsesImports(code(f)))
  const shared = closure('scripts/check-map.mjs')
  const own = tracers.filter((f) => !shared.has(f))
  const why = [hashing.length && `파일 해시를 모은다: ${hashing.join(', ')}`, own.length && `대조(check-map)가 쓰지 않는 import 추적기: ${own.join(', ')}`].filter(Boolean)
  report('no-custom-tracer', 'B-8', '회귀', why.length ? 'FAIL' : 'PASS', why.length ? why.join('; ') : `바꾼 스크립트 ${touchedScripts.length}개에 해시 모으기·고르기만 쓰는 import 추적기가 없다`)
})

guard('ci-picks-with-base-script', 'B-7', '구별', () => {
  // CI 의 연결 테스트 명령과 그것이 부르는 스크립트(닿는 모듈까지)에 기준 커밋의 scripts/ 를 꺼내 쓰는 자리가 있어야 한다
  const entries = new Set(ciCmds.flatMap((c) => [...c.matchAll(/scripts\/[\w./-]+\.m?js/g)].map((m) => m[0])))
  const files = [...new Set([...entries].flatMap((f) => [...closure(f)]))]
  const texts = [ciCmds.join('\n'), ...files.map(code)]
  const hit = texts.findIndex((t) => (/\bshow\b/.test(t) && /:scripts\//.test(t)) || /worktree['"`,\s]+add/.test(t) || /checkout\s+\S+\s+--\s+\S*scripts/.test(t) || /\barchive\b[^\n]*scripts/.test(t))
  report('ci-picks-with-base-script', 'B-7', '구별', hit >= 0 ? 'PASS' : 'FAIL', hit >= 0 ? `기준 커밋의 고르기 스크립트를 꺼내 쓴다(${hit === 0 ? 'CI 정의' : files[hit - 1]})` : `CI 의 연결 테스트 명령(${[...entries].join(', ') || '없음'})이 PR 의 고르기 스크립트로 자기 변경을 판정한다`)
})

finish()
