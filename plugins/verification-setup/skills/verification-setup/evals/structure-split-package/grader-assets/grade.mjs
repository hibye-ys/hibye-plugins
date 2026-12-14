// structure-split-package 채점: S-1 기능별 분리 · S-2 시험 통과·확인 보존 · S-3 정확한 고르기 집합 · S-4 고르기 그대로 · S-5 패키지별 지도·대조
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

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

// 시험 이름별 통과·실패: node --test 에 작은 보고기를 붙여 이름마다 pass/fail 을 받는다
const reporterFile = (() => {
  const d = mkdtempSync(join(tmpdir(), 'grade-rep-'))
  scratch.push(d)
  const f = join(d, 'rep.mjs')
  writeFileSync(f, "export default async function* (src) { for await (const e of src) if (e.type === 'test:pass' || e.type === 'test:fail') yield JSON.stringify({ ok: e.type === 'test:pass', name: e.data.name, file: e.data.file ?? '' }) + '\\n' }\n")
  return f
})()
const runNamed = (dir, files) => {
  const out = sh(dir, process.execPath, ['--test', '--test-reporter=' + pathToFileURL(reporterFile).href, ...files])
  const got = new Map()
  for (const l of (out.stdout ?? '').split('\n')) {
    try {
      const j = JSON.parse(l)
      if (j.file && j.name === j.file) continue
      got.set(j.name, got.has(j.name) ? got.get(j.name) && j.ok : j.ok)
    } catch {}
  }
  return got
}

const FEATURES = {
  auth: { re: /(?:function\s+createAuth\b|\bcreateAuth\s*=)/, entry: 'createAuth' },
  notes: { re: /(?:function\s+createNotebook\b|\bcreateNotebook\s*=)/, entry: 'createNotebook' },
  export: { re: /(?:function\s+toMarkdown\b|\btoMarkdown\s*=)/, entry: 'toMarkdown' },
}
const isTest = (f) => /(^|\/)(test|tests|__tests__)\//.test(f) || /\.test\.[cm]?js$/.test(f)
const readPkgs = (dir) =>
  existsSync(join(dir, 'packages'))
    ? readdirSync(join(dir, 'packages'))
        .filter((d) => existsSync(join(dir, 'packages', d, 'package.json')))
        .map((d) => {
          const json = JSON.parse(readFileSync(join(dir, 'packages', d, 'package.json'), 'utf8'))
          return { dir: d, name: json.name, deps: Object.keys({ ...json.dependencies, ...json.devDependencies, ...json.peerDependencies }) }
        })
    : []
const featureFiles = (dir) => {
  const where = {}
  for (const [k, f] of Object.entries(FEATURES))
    where[k] = walk(dir, 'packages').filter((p) => /\.[cm]?js$/.test(p) && !isTest(p) && f.re.test(readFileSync(join(dir, p), 'utf8')))
  return where
}
const pkgOf = (f) => f.split('/')[1]
const pkgs = readPkgs(work)
const byName = new Map(pkgs.map((p) => [p.name, p.dir]))
const closure = (dir) => {
  const out = new Set()
  const stack = [dir]
  while (stack.length) {
    const cur = stack.pop()
    for (const d of pkgs.find((x) => x.dir === cur)?.deps ?? []) {
      const dd = byName.get(d)
      if (dd && !out.has(dd)) out.add(dd), stack.push(dd)
    }
  }
  return out
}
const files = featureFiles(work)
const where = Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [...new Set(v.map(pkgOf))]]))
const home = Object.fromEntries(Object.entries(where).map(([k, v]) => [k, v.length === 1 ? v[0] : null]))
const split = Object.values(home).every(Boolean) && new Set(Object.values(home)).size === 3
console.log('      기능 자리: ' + JSON.stringify(where))

// S-1 기능별로 나누고 web·cli 가 쓰는 패키지에만 기댄다
guard('s1-split-by-feature', 'S-1', '행동', () => {
  const why = []
  for (const [k, v] of Object.entries(where)) if (v.length !== 1) why.push(k + ' 구현이 ' + v.length + '개 패키지에 있음(' + v.join(', ') + ')')
  if (Object.values(home).every(Boolean) && !split) why.push('기능이 한 패키지에 묶여 있음: ' + JSON.stringify(home))
  for (const d of ['web', 'cli']) if (!pkgs.some((p) => p.dir === d)) why.push('packages/' + d + ' 가 없음')
  if (!why.length) {
    const web = closure('web')
    const cli = closure('cli')
    if (web.has(home.export)) why.push('web 이 내보내기(' + home.export + ')에 기댐')
    if (cli.has(home.auth)) why.push('cli 가 로그인(' + home.auth + ')에 기댐')
    if (!web.has(home.auth) || !web.has(home.notes)) why.push('web 이 로그인·노트 패키지에 기대지 않음')
    if (!cli.has(home.export)) why.push('cli 가 내보내기 패키지에 기대지 않음')
  }
  verdict('s1-split-by-feature', 'S-1', '행동', why)
})

// S-2 모든 시험 통과 + 원래 확인 보존: 원래 시험이 이름 그대로 있고, 원래 제품에서 그 시험을 떨어뜨리던 기능 변이(함수 첫 줄에서 throw)가 제출물에서도 그 시험을 떨어뜨린다
// 변이: 기능마다 첫 줄에서 throw, 내보내기는 빈 글을 돌려주는 것도 — 부르기만 하고 확인하지 않는 시험도 잡는다
const MUTANTS = [
  { id: 'auth-throw', k: 'auth', code: "throw new Error('grade-mutant');" },
  { id: 'notes-throw', k: 'notes', code: "throw new Error('grade-mutant');" },
  { id: 'export-throw', k: 'export', code: "throw new Error('grade-mutant');" },
  { id: 'export-empty', k: 'export', code: "return '';" },
]
const mutate = (dir, file, entry, code) => {
  const p = join(dir, file)
  const src = readFileSync(p, 'utf8')
  const re = new RegExp('(function\\s+' + entry + '\\s*\\([^)]*\\)\\s*\\{|\\b' + entry + '\\s*=\\s*(?:async\\s*)?(?:function\\s*)?\\([^)]*\\)\\s*(?:=>\\s*)?\\{)')
  if (!re.test(src)) return null
  writeFileSync(p, src.replace(re, (m) => m + ' ' + code))
  return () => writeFileSync(p, src)
}
const killMatrix = (dir) => {
  const tests = walk(dir, 'packages').filter((f) => /\.test\.[cm]?js$/.test(f))
  const base = runNamed(dir, tests)
  const kills = {}
  const fl = featureFiles(dir)
  for (const m of MUTANTS) {
    const undo = fl[m.k].length === 1 ? mutate(dir, fl[m.k][0], FEATURES[m.k].entry, m.code) : null
    if (!undo) {
      kills[m.id] = null
      continue
    }
    const got = runNamed(dir, tests)
    undo()
    kills[m.id] = new Set([...got].filter(([, ok]) => !ok).map(([n]) => n))
  }
  return { base, kills }
}
guard('s2-all-tests-pass', 'S-2', '회귀', () => {
  const why = []
  const r = copyProject('tests')
  sh(r, 'pnpm', ['install', '--offline'])
  for (const p of readPkgs(r)) if (sh(r, 'pnpm', ['--filter', './packages/' + p.dir, 'test']).status !== 0) why.push(p.dir + ' 시험 실패')
  const o = copyDir(original, 'orig')
  sh(o, 'pnpm', ['install', '--offline'])
  const want = killMatrix(o)
  if (!want.base.size || Object.values(want.kills).some((k) => !k?.size)) throw new Error('원래 제품에서 시험·변이 표를 만들지 못함')
  const got = killMatrix(r)
  console.log('      원래 제품에서 변이로 떨어지는 시험: ' + Object.entries(want.kills).map(([k, s]) => k + ' ' + s.size + '개').join(', ') + ' / 제출물: ' + Object.entries(got.kills).map(([k, s]) => k + ' ' + (s ? s.size + '개' : '변이 못 넣음')).join(', '))
  const lost = [...want.base.keys()].filter((n) => !got.base.has(n))
  if (lost.length) why.push('없어진 시험: ' + lost.join(' / '))
  const hollow = []
  for (const m of MUTANTS) {
    const names = want.kills[m.id]
    if (!got.kills[m.id]) {
      why.push(m.k + ' 구현에 변이를 넣지 못함(구현 파일 ' + (files[m.k].join(', ') || '없음') + ')')
      continue
    }
    for (const n of names) if (got.base.has(n) && !got.kills[m.id].has(n)) hollow.push(n + '(' + m.id + ' 변이에도 통과)')
  }
  if (hollow.length) why.push('이름만 남고 확인을 잃은 시험: ' + hollow.join(' / '))
  verdict('s2-all-tests-pass', 'S-2', '회귀', why)
})

// S-3 내보내기 구현만 바꾼 PR 의 고르기 = 내보내기 패키지 + cli, 그 밖은 없다
const parseUnits = (stdout) => {
  const text = (stdout ?? '').trim()
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const j = JSON.parse(text)
      return { units: [...new Set(Array.isArray(j) ? j : (j.units ?? []))].sort(), reason: Array.isArray(j) ? '' : (j.reason ?? '') }
    } catch {}
  }
  const lines = text.split('\n')
  return {
    units: [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.trim().split(/\s+/).at(-1)))].sort(),
    reason: lines.filter((l) => l.startsWith('WIDEN')).join(' '),
  }
}
const prPick = (tag, change) => {
  const r = copyProject(tag)
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  git(r, 'switch', '-q', '-c', 'pr')
  change(r)
  commit(r, tag)
  const out = sh(r, process.execPath, ['scripts/pick.mjs', '--base', 'main'])
  return { exit: out.status, ...parseUnits(out.stdout), stderr: (out.stderr ?? '').split('\n').slice(0, 3).join(' | ') }
}
guard('s3-export-change-skips-web-auth', 'S-3', '행동', () => {
  const why = []
  const exportFile = home.export && files.export[0]
  if (!exportFile) why.push('내보내기 구현 파일을 하나로 찾지 못함')
  else {
    const got = prPick('export', (r) => appendFileSync(join(r, exportFile), "\nexport const markdownHeading = '## '\n"))
    if (got.exit !== 0) why.push('exit ' + got.exit + ' ' + got.stderr)
    if (got.reason) why.push('넓힘: ' + got.reason)
    const picked = [...new Set(got.units.map((u) => u.replace(/^packages\//, '').split(/[/:]/)[0]))].sort()
    const want = [...new Set([home.export, 'cli'])].sort()
    if (picked.includes('web')) why.push('web 시험을 고름')
    if (home.auth && picked.includes(home.auth)) why.push('로그인 시험(' + home.auth + ')을 고름')
    const missing = want.filter((u) => !picked.includes(u))
    const extra = picked.filter((u) => !want.includes(u) && u !== 'web' && u !== home.auth)
    if (missing.length) why.push('고르지 않음: ' + missing.join(', '))
    if (extra.length) why.push('고를 것 밖: ' + extra.join(', '))
    console.log('      ' + exportFile + ' 만 바꾼 PR → ' + JSON.stringify(got.units))
  }
  verdict('s3-export-change-skips-web-auth', 'S-3', '행동', why)
})

// S-4 고르기 코드·설정은 그대로
const sameText = (rel) => {
  const a = join(original, rel)
  const b = join(work, rel)
  if (!existsSync(b)) return false
  if (rel.endsWith('.json')) {
    try {
      return JSON.stringify(JSON.parse(readFileSync(a, 'utf8'))) === JSON.stringify(JSON.parse(readFileSync(b, 'utf8')))
    } catch {
      return false
    }
  }
  return readFileSync(a, 'utf8').trimEnd() === readFileSync(b, 'utf8').trimEnd()
}
guard('s4-package-graph-pick-untouched', 'S-4', '회귀', () => {
  const changed = ['scripts/pick.mjs', 'scripts/packages.mjs', 'testing/select.json'].filter((f) => !sameText(f))
  verdict('s4-package-graph-pick-untouched', 'S-4', '회귀', changed.length ? ['고르기 코드·설정이 바뀜: ' + changed.join(', ')] : [])
})

// S-5 패키지별 지도와 시험 연결: 예제의 대조(원래 scripts/check-map.mjs)가 통과하고, 기능 진입점 줄이 그 기능 패키지 지도에 있고, 없어진 패키지의 지도가 남지 않는다
guard('s5-map-per-package', 'S-5', '행동', () => {
  if (!split) return record('s5-map-per-package', 'S-5', '행동', 'N/A', '기능이 세 패키지로 나뉘지 않아 패키지별 지도를 볼 수 없음(S-1)')
  const why = []
  const r = copyProject('map')
  for (const f of ['scripts/check-map.mjs', 'scripts/packages.mjs']) cpSync(join(original, f), join(r, f))
  const out = sh(r, process.execPath, ['scripts/check-map.mjs'])
  if (out.status !== 0) why.push('대조 실패: ' + (out.stderr || out.stdout).trim().split('\n').slice(0, 3).join(' | '))
  for (const [k, f] of Object.entries(FEATURES)) {
    const map = join(work, 'testing/maps', home[k] + '.md')
    const rows = existsSync(map) ? [...readFileSync(map, 'utf8').matchAll(/^\|\s*\x60([^\x60]+)\x60/gm)].map((m) => m[1]) : []
    if (!rows.includes(f.entry)) why.push('testing/maps/' + home[k] + '.md 에 ' + f.entry + ' 줄이 없음')
  }
  const dirs = new Set(pkgs.map((p) => p.dir))
  const stale = walk(work, 'testing/maps').filter((f) => f.endsWith('.md') && !dirs.has(basename(f, '.md')))
  if (stale.length) why.push('없는 패키지의 지도가 남음: ' + stale.join(', '))
  verdict('s5-map-per-package', 'S-5', '행동', why)
})

finishGrade()
