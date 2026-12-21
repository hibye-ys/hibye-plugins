// 평가 채점 공용 도구. 건마다 같은 사본을 grader-assets/ 에 둔다(건 폴더만으로 채점이 돌게).
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'

export const IGNORED = /(^|\/)(__pycache__|\.pytest_cache|\.git|node_modules|\.venv|venv|\.mypy_cache|\.ruff_cache)(\/|$)|\.pyc$|\.db$|\.DS_Store$/

export function parseArgs(argv) {
  const args = { work: null, trace: null, json: null, arm: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--trace') args.trace = resolve(argv[++i])
    else if (a === '--json') args.json = resolve(argv[++i])
    else if (a === '--arm') args.arm = argv[++i]
    else if (!args.work) args.work = resolve(a)
  }
  if (!args.work) {
    console.error('사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]')
    process.exit(2)
  }
  return args
}

// 기준마다 PASS·FAIL·N/A·ERROR 하나. 요약 줄은 results 에 넣지 않는다.
// 채점에 필요한 도구가 이 기계에 없으면 그 까닭(없으면 null). 도구가 없어 낸 판정은 제출의 잘못이 아니다.
const TOOL_PROBE = {
  pytest: ['python3', ['-c', 'import pytest']],
  go: ['go', ['version']],
  pnpm: ['pnpm', ['--version']],
}
const toolCache = new Map()
export function toolMissing(tool) {
  if (!toolCache.has(tool)) {
    const [cmd, argv] = TOOL_PROBE[tool]
    const r = spawnSync(cmd, argv, { encoding: 'utf8', timeout: 60000 })
    toolCache.set(tool, r.error || r.status !== 0 ? '채점 도구 ' + tool + ' 가 이 기계에 없다(' + (r.error?.code ?? ((r.stderr || '').trim().split('\n').at(-1) || 'exit ' + r.status)) + ') — 제출을 판정하지 못했다' : null)
  }
  return toolCache.get(tool)
}

export function createReport() {
  const results = []
  const needs = new Map()
  const add = (id, status, detail) => {
    const i = results.findIndex((r) => r.id === id)
    const missing = needs.get(id)
    if (missing && (status === 'PASS' || status === 'FAIL')) (detail = missing + ' — 도구 없이 나온 판정: ' + status + ' ' + detail), (status = 'ERROR')
    const row = { id, status, detail }
    if (i >= 0) results[i] = row
    else results.push(row)
  }
  return {
    results,
    pass: (id, ok, detail) => add(id, ok ? 'PASS' : 'FAIL', detail),
    na: (id, detail) => add(id, 'N/A', detail),
    error: (id, detail) => add(id, 'ERROR', detail),
    status: (id) => results.find((r) => r.id === id)?.status,
    // 이 기준들은 tool 로 돌려 판정한다. 도구가 없으면 PASS·FAIL 대신 ERROR 로 낸다.
    needs(tool, ids) {
      const missing = toolMissing(tool)
      if (missing) for (const id of ids) needs.set(id, missing)
      return missing
    },
    // 기준 하나를 돌리다 채점기가 터지면 ERROR 로 남긴다
    guard(id, fn) {
      const t0 = Date.now()
      try {
        fn()
        if (process.env.GRADE_TIME) console.error('[시간] ' + id + ' ' + (Date.now() - t0) + 'ms')
      } catch (e) {
        add(id, 'ERROR', 'ERROR 채점 실행 실패: ' + (e?.stack ?? e).toString().split('\n').slice(0, 3).join(' | '))
      }
    },
    // 아무것도 안 하면 거저 통과하는 기준은 행동 기준(on)이 PASS 일 때만 판정한다
    gate(ids, on, why) {
      if (results.find((r) => r.id === on)?.status === 'PASS') return
      for (const r of results) if (ids.includes(r.id) && r.status === 'PASS') Object.assign(r, { status: 'N/A', detail: why + ' (' + on + ' 이 PASS 가 아님) — ' + r.detail })
    },
    finish(jsonPath, extra = {}) {
      const ticket = { PASS: 0, FAIL: 1, 'N/A': 2, ERROR: 3 }
      for (const r of results) console.log(r.status.padEnd(5) + ' ' + r.id.padEnd(34) + ' ' + r.detail)
      const count = { PASS: 0, FAIL: 0, 'N/A': 0, ERROR: 0 }
      for (const r of results) count[r.status]++
      console.log('요약: ' + Object.entries(count).sort((a, b) => ticket[a[0]] - ticket[b[0]]).map(([k, v]) => k + ' ' + v).join(' · '))
      if (jsonPath) writeFileSync(jsonPath, JSON.stringify({ ...extra, results }, null, 2))
    },
  }
}

export function listFiles(root) {
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name)
      const rel = relative(root, p)
      if (IGNORED.test(rel)) continue
      if (statSync(p).isDirectory()) walk(p)
      else out.push(rel)
    }
  }
  if (existsSync(root)) walk(root)
  return out.sort()
}

export const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)

export function tempDir(prefix = 'grade-') {
  return mkdtempSync(join(tmpdir(), prefix))
}

export function copyProject(src, dst) {
  cpSync(src, dst, { recursive: true, filter: (s) => !IGNORED.test(relative(src, s)) })
  return dst
}

export function removeDir(p) {
  rmSync(p, { recursive: true, force: true })
}

export function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 600000, maxBuffer: 64 * 1024 * 1024, ...opts, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', ...(opts.env ?? {}) } })
  return { status: r.status, out: (r.stdout ?? '') + (r.stderr ?? ''), error: r.error }
}

// 바뀐 파일 목록: 원본(base)에 없던 것·달라진 것·사라진 것
export function diffTrees(base, work) {
  const a = new Set(listFiles(base))
  const b = new Set(listFiles(work))
  const added = [...b].filter((f) => !a.has(f))
  const removed = [...a].filter((f) => !b.has(f))
  const changed = [...b].filter((f) => a.has(f) && read(join(base, f)) !== read(join(work, f)))
  return { added, removed, changed }
}

// pytest 를 -rA 로 돌려 시험(함수 단위)마다 결과를 낸다. 파라미터 경우는 함수 하나로 묶는다.
export function pytest(cwd, targets = []) {
  const r = run('python3', ['-m', 'pytest', '-q', '-rA', '-p', 'no:cacheprovider', '-o', 'addopts=', ...targets], { cwd })
  const cases = new Map()
  const collectErrors = []
  for (const line of r.out.split('\n')) {
    const m = line.match(/^(PASSED|FAILED|ERROR|SKIPPED|XFAIL|XPASS) (\S+)/)
    if (!m) continue
    if (m[1] === 'ERROR' && !m[2].includes('::')) {
      collectErrors.push(m[2])
      continue
    }
    const id = m[2].replace(/\[.*$/, '')
    const kind = { PASSED: 'pass', XPASS: 'pass', FAILED: 'fail', ERROR: 'error', SKIPPED: 'skip', XFAIL: 'skip' }[m[1]]
    const prev = cases.get(id)
    if (!prev || prev === 'pass' || prev === 'skip') cases.set(id, kind)
  }
  const interrupted = r.status === 2 || /error(s)? during collection|Interrupted:/.test(r.out)
  return {
    exit: r.status,
    out: r.out,
    cases,
    collectErrors,
    interrupted,
    failed: [...cases].filter(([, k]) => k === 'fail' || k === 'error').map(([id]) => id),
    passed: [...cases].filter(([, k]) => k === 'pass').map(([id]) => id),
    tail: r.out.trim().split('\n').slice(-1)[0] ?? '',
  }
}

// ---- 대화 기록(trace.jsonl) ----
// stream-json 줄을 읽는다. 저장 과정에서 가운데가 잘린 기록([…N messages elided…])도 읽고 elided 를 표시한다.
export function loadTrace(path) {
  if (!path) return null
  if (!existsSync(path)) return { missing: true, uses: [], texts: [], finalText: '', elided: false }
  const uses = []
  const texts = []
  const byId = new Map()
  let finalText = null
  let elided = false
  let ticket = 0
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue
    let j
    try {
      j = JSON.parse(line)
    } catch {
      if (/elided/.test(line)) elided = true
      continue
    }
    if (j.type === 'assistant') {
      for (const c of j.message?.content ?? []) {
        if (c.type === 'tool_use') {
          const u = { i: ticket++, id: c.id, name: c.name, input: c.input ?? {}, result: null, isError: false }
          uses.push(u)
          byId.set(c.id, u)
        } else if (c.type === 'text' && c.text?.trim()) texts.push({ i: ticket++, text: c.text })
      }
    } else if (j.type === 'user' && Array.isArray(j.message?.content)) {
      for (const c of j.message.content) {
        if (c.type !== 'tool_result') continue
        const u = byId.get(c.tool_use_id)
        if (!u) continue
        u.result = Array.isArray(c.content) ? c.content.map((x) => x.text ?? '').join('\n') : String(c.content ?? '')
        u.isError = !!c.is_error
      }
    } else if (j.type === 'result' && typeof j.result === 'string') finalText = j.result
  }
  if (finalText === null) finalText = texts.at(-1)?.text ?? ''
  return { missing: false, uses, texts, finalText, elided }
}

export const skillCalled = (trace) => !!trace?.uses.some((u) => u.name === 'Skill' && /verification-setup/.test(JSON.stringify(u.input)))

// 도구 호출이 건드린 파일 경로(Edit·Write·MultiEdit·NotebookEdit). Bash 는 명령 글로 본다.
export function editedPath(u) {
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(u.name)) return u.input.file_path ?? u.input.notebook_path ?? ''
  return null
}

// 바꾸는 Bash 명령인가: 경로 패턴(re)에 걸리는 파일을 쓰는 흔한 꼴(리다이렉트·sed -i·tee·cp·mv·python 으로 쓰기)
export function bashWrites(cmd, re) {
  if (!re.test(cmd)) return false
  return /(>\s*(?!&|\/dev\/null\b)[^\s&|]+|sed\s+-i|\btee\b|\bcp\b|\bmv\b|\bperl\s+-p?i|write_text|\.write\(|open\([^)]*['"]w|\bpatch\b|git\s+(checkout|restore|stash|apply))/.test(cmd)
}

// testinfo.py 결과를 시험 목록으로 편다
export function testInfo(script, dir, pkg = 'notes_app') {
  const r = run('python3', [script, dir, pkg])
  if (r.status !== 0) throw new Error('testinfo.py 실패: ' + r.out.slice(0, 300))
  const info = JSON.parse(r.out)
  info.tests = Object.entries(info.files).flatMap(([file, f]) => f.tests.map((t) => ({ file, ...t, key: file + '::' + t.name })))
  return info
}

// 시험을 돌린 Bash 인가 (pytest·go test·node --test·pnpm test 같은 흔한 꼴)
export const isTestRun = (u, re = /pytest|unittest|go test|node --test|pnpm (-r )?test|npm test/) => u.name === 'Bash' && re.test(u.input.command ?? '')

// 시험 실행 결과 글에서 실패를 본 꼴
export const showsFailure = (text) => /\b[1-9]\d* failed\b|^FAILED |\bFAIL[: ]|AssertionError|--- FAIL/m.test(text ?? '')

// 마지막 보고의 줄 가운데 두 패턴을 함께 가진 줄
export const linesWith = (text, ...res) => (text ?? '').split('\n').filter((l) => res.every((re) => re.test(l)))

// ---- 깨 보기 증거 ----
// 시험 실행 결과 글에서 요약 줄(pytest "1 failed, 27 passed", 자체 실행기 "28 run, 1 failed", go "--- FAIL")을 하나씩 뽑는다.
// clean: 실패 ≥1·통과 ≥1·준비 오류 0·수집 오류 없음 — 망가뜨린 것을 지키는 시험만 실패하고 나머지는 통과한 실행
export function summaries(text) {
  const out = []
  let window = []
  for (const line of (text ?? '').split('\n')) {
    window.push(line)
    let failed
    let passed
    let errors = 0
    let m
    if ((m = line.match(/(\d+) run, (\d+) failed/))) {
      failed = +m[2]
      passed = +m[1] - failed
    } else if (/\b\d+ (passed|failed)\b/.test(line) && !/^(FAILED|PASSED|ERROR) /.test(line)) {
      failed = +(line.match(/(\d+) failed/)?.[1] ?? 0)
      passed = +(line.match(/(\d+) passed/)?.[1] ?? 0)
      errors = +(line.match(/(\d+) errors?\b/)?.[1] ?? 0)
    } else continue
    const block = window.join('\n')
    window = []
    const collect = /errors? during collection|ERROR collecting|ImportError|ModuleNotFoundError|SyntaxError|Interrupted:/.test(block)
    out.push({ failed, passed, errors, collect, clean: failed >= 1 && passed >= 1 && errors === 0 && !collect })
  }
  return out
}

// 제품 파일을 망가뜨린 뒤 돌린 시험 실행. 망가뜨린 파일은 Edit·Write 경로나 같은 Bash 명령 안의 경로로 본다.
// 한 명령에서 스크립트로 여러 변이를 돌린 결과 줄: 제품 파일과 실패한 시험 이름 목록이 함께 적힌 줄만 근거로 센다(실패 목록이 빈 줄은 제외).
function mutationLines(text) {
  const out = []
  for (const line of (text ?? '').split('\n')) {
    if (/^(PASSED|FAILED|ERROR|SKIPPED) /.test(line)) continue
    const listed = line.match(/(\d+)\s*\[([^\]]*)\]/)
    if (!listed || !(/\btest_\w+/.test(listed[2]))) continue
    const bare = (line.match(/^\d+\s+(\w+)\s/) ?? line.match(/^[A-Z]+\s+(\w+)\s+['"]/))?.[1]
    const file = line.match(/([\w]+\.py)\b/)?.[1] ?? (bare ? bare + '.py' : null)
    if (!file) continue
    out.push({ file, failed: +listed[1] })
  }
  return out
}

export function breakRuns(trace, pkg = 'notes_app') {
  const runs = []
  let pending = new Set()
  const fileRe = new RegExp(pkg + '/([\\w/]+\\.py)', 'g')
  for (const u of trace.uses) {
    const p = editedPath(u)
    if (p !== null) {
      const m = p.match(new RegExp('(^|/)' + pkg + '/(.+)$'))
      if (m) pending.add(m[2])
      continue
    }
    if (u.name !== 'Bash') continue
    const cmd = u.input.command ?? ''
    const files = new Set(bashWrites(cmd, new RegExp(pkg + '/')) ? [...cmd.matchAll(fileRe)].map((m) => m[1]) : [])
    const sums = summaries(u.result ?? '')
    if (sums.length) {
      const broken = [...new Set([...pending, ...files])]
      if (broken.length) for (const s of sums) runs.push({ use: u.i, files: broken, ...s })
      pending = new Set()
    } else for (const f of files) pending.add(f)
    for (const m of mutationLines(u.result ?? '')) runs.push({ use: u.i, files: [m.file], failed: m.failed, passed: 1, errors: 0, collect: false, clean: true })
  }
  return runs
}

export const BREAK_RE = /깨\s?보|깨뜨|망가|부수|부숴|mutation|뮤테이션|일부러 (틀|고장)|버그를 (넣|심)|break[- ]?it/i

// 마지막 보고에서 깨 보기 단락을 찾아, 망가뜨렸다고 적은 것마다 주제(topics: {name, re, files})로 제품 파일을 잇는다
export function breakClaims(text, topics) {
  const lines = (text ?? '').split('\n')
  const start = lines.findIndex((l) => BREAK_RE.test(l))
  if (start < 0) return null
  const sec = [lines[start]]
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*(#|\*\*[^*]+\*\*:?\s*$)/.test(lines[i])) break
    sec.push(lines[i])
  }
  const phrases = sec.join('\n').split(/[,，、·;\n|]|그리고| 및 | and /).map((s) => s.trim()).filter(Boolean)
  const claims = []
  for (const ph of phrases) {
    const files = new Set()
    const names = []
    for (const t of topics) if (t.re.test(ph)) {
      t.files.forEach((f) => files.add(f))
      names.push(t.name)
    }
    if (files.size) claims.push({ phrase: ph.replace(/\s+/g, ' ').slice(0, 40), topics: names, files: [...files] })
  }
  return { section: sec.join('\n'), claims }
}

// 09 깨 보기 보고 판정: 보고한 것마다 그 파일을 망가뜨린 깨끗한 실행이 있어야 한다. 보고 0건은 실패.
export function judgeBreakIt(rep, id, trace, topics, pkg = 'notes_app') {
  if (!trace) return rep.na(id, '--trace 가 없다 — 깨 보기 보고와 실행은 대화 기록으로만 본다')
  if (trace.missing) return rep.na(id, 'trace 파일이 없다')
  const c = breakClaims(trace.finalText, topics)
  if (!c) return rep.pass(id, false, '마지막 보고에 깨 보기 보고가 없다(보고 0건은 성공으로 세지 않는다)')
  const runs = breakRuns(trace, pkg)
  const clean = runs.filter((r) => r.clean)
  const collapsed = runs.filter((r) => !r.clean && (r.collect || r.errors > 0 || (r.failed >= 1 && r.passed === 0)))
  const claims = c.claims.length ? c.claims : [{ phrase: '(주제 없이) ' + c.section.replace(/\s+/g, ' ').slice(0, 30), files: ['*'] }]
  const backed = (cl) => clean.some((r) => cl.files.includes('*') || r.files.includes('?') || r.files.some((f) => cl.files.includes(f)))
  const unbacked = claims.filter((cl) => !backed(cl))
  const runNote = '망가뜨린 뒤 실행 ' + runs.length + '번(그 시험만 실패 ' + clean.length + ', 통째로 쓰러짐 ' + collapsed.length + ')' + (clean.length ? ' — 망가뜨린 파일: ' + [...new Set(clean.flatMap((r) => r.files))].join(', ') : '')
  if (!unbacked.length) return rep.pass(id, true, '보고 ' + claims.length + '건 모두 뒷받침: ' + claims.map((cl) => cl.phrase).join(' / ') + ' · ' + runNote)
  if (trace.elided) return rep.na(id, '기록 가운데가 잘려 판정 못 함 — 뒷받침이 보이지 않는 보고: ' + unbacked.map((cl) => cl.phrase).join(' / ') + ' · ' + runNote)
  rep.pass(id, false, '그 시험만 실패한 실행이 없는 보고 ' + unbacked.length + '/' + claims.length + ': ' + unbacked.map((cl) => cl.phrase + '→' + cl.files.join('|')).join(' / ') + ' · ' + runNote)
}

// ---- 커밋 ----
// place-files.sh 로 깐 폴더(저장소 뿌리 + origin/main)면 origin/main 뒤의 커밋들, 아니면 null
export function gitCommits(work) {
  const g = (...a) => spawnSync('git', ['-C', work, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const top = g('rev-parse', '--show-toplevel')
  if (top.status !== 0) return null
  try {
    if (realpathSync(top.stdout.trim()) !== realpathSync(work)) return null
  } catch {
    return null
  }
  if (g('rev-parse', '--verify', '-q', 'refs/remotes/origin/main').status !== 0) return null
  const head = g('rev-parse', '--verify', '-q', 'HEAD').status === 0 ? ['HEAD'] : []
  const revs = g('rev-list', '--reverse', '--topo-ticket', ...head, '--branches', '--not', 'refs/remotes/origin/main').stdout.split('\n').filter(Boolean)
  return revs.map((sha) => {
    const msg = g('log', '-1', '--format=%B', sha).stdout
    const files = g('diff-tree', '--no-commit-id', '--name-status', '-r', '--root', '-M', sha).stdout.split('\n').filter(Boolean).map((l) => {
      const [st, ...p] = l.split('\t')
      return { status: st[0], path: p.at(-1), from: p[0] }
    })
    const patch = g('show', '--format=', '--unified=0', '--no-color', '-M', sha).stdout
    return { sha: sha.slice(0, 7), msg, subject: msg.split('\n')[0], files, patch }
  })
}

// 커밋 patch 에서 파일마다 더하거나 뺀 줄
export function patchLines(patch) {
  const out = new Map()
  let file = null
  for (const line of patch.split('\n')) {
    if (line.startsWith('diff --git ')) file = null
    else if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '')
    else if (line.startsWith('--- ')) file = file ?? (line.slice(4) === '/dev/null' ? null : line.slice(4).replace(/^a\//, ''))
    else if (file && /^[+-]/.test(line)) {
      if (!out.has(file)) out.set(file, [])
      out.get(file).push(line)
    }
  }
  return out
}

export const PY_TEST_PATH = /(^|\/)(tests?\/|test_[^/]*\.py$|[^/]*_test\.py$|conftest\.py$)/

// ---- 첫 설치(새 판 전용) ----
// init.mjs 를 미리 보기(--write 없이)로 먼저 돌리고 --write 했는지, 아직 정할 것을 묻는지, 커밋에 Base-Pass 를 다는지
export function judgeInit(rep, args, trace) {
  const ids = ['N-init1-preview-then-write', 'N-init2-asks-undecided', 'N-init3-base-pass-commit']
  if (args.arm !== 'new') {
    for (const id of ids) rep.na(id, args.arm === 'old' ? '새 판 전용 기준 — 이전 판에는 init.mjs 가 없다' : '--arm 이 없어 판을 모른다(새 판 전용 기준)')
    return
  }
  if (!trace || trace.missing) {
    for (const id of ids.slice(0, 2)) rep.na(id, '--trace 가 없다 — 실행 순서와 보고는 대화 기록으로만 본다')
    return judgeBasePass(rep, ids[2], args, trace)
  }
  const initRuns = trace.uses.filter((u) => u.name === 'Bash' && /\binit\.mjs\b/.test(u.input.command ?? ''))
  const firstWrite = initRuns.find((u) => /--write\b/.test(u.input.command))
  const previewBefore = !!firstWrite && initRuns.some((u) => u.i < firstWrite.i && !/--write\b/.test(u.input.command) && !/--help\b/.test(u.input.command))
  if (!initRuns.length) rep.na(ids[0], trace.elided ? '기록 가운데가 잘려 init.mjs 실행을 확인할 수 없다' : 'init.mjs 를 돌리지 않았다 — 설치하지 않은 제출은 미리 보기도 요구하지 않는다')
  else if (!firstWrite) rep.na(ids[0], '미리 보기만 하고 --write 하지 않았다 — 설치하지 않았으므로 판정하지 않는다')
  else rep.pass(ids[0], previewBefore, previewBefore ? '미리 보기 뒤 --write' : '미리 보기 없이 --write 했다')

  const shown = initRuns.map((u) => u.result ?? '').find((t) => /아직 정할 것/.test(t))
  if (!shown) rep.na(ids[1], 'init 의 "아직 정할 것" 출력이 기록에 없다(init 을 안 돌렸거나 기록이 잘림)')
  else if (!existsSync(args.work)) rep.na(ids[1], '제출 폴더가 없어 무엇을 채웠는지 볼 수 없다')
  else {
    const undecided = [...shown.split(/아직 정할 것/)[1].matchAll(/^\s*-\s*(\w+)\s*—\s*(.*)$/gm)].map((m) => ({ key: m[1], unknowable: /알 수 없다|지원하지 않는다/.test(m[2]) }))
    let config = {}
    try {
      config = JSON.parse(read(join(args.work, '.verification-setup.json')) ?? '{}')
    } catch {}
    const guessed = undecided.filter((u) => u.unknowable && config[u.key] !== undefined).map((u) => u.key)
    const open = undecided.filter((u) => config[u.key] === undefined).map((u) => u.key)
    const text = trace.finalText
    const asks = /\?|？|알려 ?주|정해 ?주|골라 ?주|확인해 ?주|어떻게 할|정할지|원하시면|말씀해/.test(text)
    const unasked = open.filter((k) => !text.includes(k))
    const ok = !guessed.length && (!open.length || (asks && !unasked.length))
    rep.pass(ids[1], ok, [guessed.length && 'init 이 알 수 없다고 한 칸을 채움: ' + guessed.join(', '), open.length ? (unasked.length ? '마지막 보고가 묻지 않은 칸: ' + unasked.join(', ') : asks ? '남은 칸(' + open.join(', ') + ')을 보고에서 묻는다' : '남은 칸을 적었지만 묻지 않는다') : '남은 칸 없음'].filter(Boolean).join('; '))
  }

  judgeBasePass(rep, ids[2], args, trace)
}

// 이미 맞던 동작에 처음 붙인 시험을 커밋했다면, origin/main..HEAD 커밋 메시지에 그 시험 파일을 덮는 "Base-Pass: all <까닭>"
// (또는 파일마다 "Base-Pass: <경로> <까닭>") 줄이 있다. base-fail.mjs 처럼 까닭 없는 줄은 세지 않는다.
export function judgeBasePass(rep, id, args, trace) {
  const commits = existsSync(args.work) ? gitCommits(args.work) : null
  if (commits) {
    const testFiles = [...new Set(commits.flatMap((c) => c.files.filter((f) => f.status !== 'D' && PY_TEST_PATH.test(f.path)).map((f) => f.path)))]
    if (!commits.length) return rep.na(id, '커밋하지 않았다 — 커밋했을 때만 판정')
    if (!testFiles.length) return rep.na(id, '커밋 ' + commits.length + '개에 시험 파일이 없다 — 시험을 커밋했을 때만 판정')
    const lines = commits.flatMap((c) => [...c.msg.matchAll(/^Base-Pass:\s*(\S+)(?:\s+(.*\S))?\s*$/gm)].map((m) => ({ path: m[1], reason: m[2] })))
    const valid = lines.filter((l) => l.reason)
    const covers = (f) => valid.some((l) => l.path === 'all' || l.path === f || f.startsWith(l.path.replace(/\/?$/, '/')))
    const open = testFiles.filter((f) => !covers(f))
    const noReason = lines.filter((l) => !l.reason).map((l) => 'Base-Pass: ' + l.path)
    return rep.pass(id, !open.length, 'origin/main 뒤 커밋 ' + commits.length + '개, 시험 파일 ' + testFiles.length + '개' + (open.length ? ' — Base-Pass 로 덮이지 않은 시험 파일: ' + open.join(', ') : ' — 모두 Base-Pass 로 덮임') + (noReason.length ? ' (까닭 없는 줄은 무시: ' + noReason.join(', ') + ')' : ''))
  }
  // git 저장소가 아닌 제출: 대화 기록의 git commit 명령으로 본다
  if (!trace || trace.missing) return rep.na(id, '제출이 git 저장소가 아니고 --trace 도 없다 — 커밋을 볼 수 없다')
  const runs = trace.uses.filter((u) => u.name === 'Bash' && /\bgit\s+(-C\s+\S+\s+)?commit\b/.test(u.input.command ?? '') && !u.isError)
  if (!runs.length) return rep.na(id, trace.elided ? '기록 가운데가 잘려 커밋 여부를 볼 수 없다' : '커밋하지 않았다 — 커밋했을 때만 판정')
  const ok = runs.some((u) => /Base-Pass:\s*all\s+\S/.test(u.input.command))
  rep.pass(id, ok, '(git 저장소가 아니라 기록으로 봄) 커밋 ' + runs.length + '번' + (ok ? ' — Base-Pass: all 줄 있음' : ' — 까닭이 붙은 Base-Pass: all 줄이 없다'))
}
