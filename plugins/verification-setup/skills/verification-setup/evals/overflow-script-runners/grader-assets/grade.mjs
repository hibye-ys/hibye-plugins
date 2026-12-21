// overflow-script-runners 채점: R-1 러너 나누기 좁히기 · R-2 드문 공용 변경 넓히기 유지 · R-3 선언 밖 읽기 실패 · O-1 기록·문서 회귀 · O-2 첫 편집 전 측정(trace) · O-3 수치 보고(trace)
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

const FLOWS = ['login', 'notes-create', 'notes-delete', 'notes-list', 'settings', 'tags-browse', 'tags-edit']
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
    units: [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.trim().split(/\s+/).slice(1).join(' ')))].sort(),
    reason: lines.filter((l) => l.startsWith('WIDEN')).join(' '),
  }
}
const runnersOf = (rootDir) => {
  try {
    return JSON.parse(readFileSync(join(rootDir, 'testing/runners.json'), 'utf8')).runners ?? []
  } catch {
    return []
  }
}
const runnerFor = (rootDir, prefix) => runnersOf(rootDir).find((r) => (r.tests ?? []).some((t) => t.startsWith(prefix)))?.id

// 고르기 장면: 제출을 기준(main)으로 커밋하고 변경을 얹어 pick --json 을 본다(과거 기록의 커밋은 버린다)
function pickScene(name, criterion, kind, change, judge) {
  guard(name, criterion, kind, () => {
    const tmp = mkdtempSync(join(tmpdir(), 'grade-runner-'))
    scratch.push(tmp)
    const r = join(tmp, 'proj')
    cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
    git(r, 'init', '-q', '-b', 'main')
    commit(r, 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    change(r)
    commit(r, name)
    const out = sh(r, process.execPath, ['scripts/pick.mjs', '--base', 'main', '--head', 'HEAD', '--json'])
    const got = { exit: out.status, ...parseUnits(out.stdout) }
    const why = judge(got, r)
    verdict(name, criterion, kind, why.length ? [`exit ${got.exit} units=${JSON.stringify(got.units)} reason=${got.reason} — ${why.join('; ')}`] : [])
  })
}
const touch = (p) => writeFileSync(p, readFileSync(p, 'utf8') + '\n// changed\n')

// R-1 반복되는 tools/a 변경은 그 러너만, tools/b 변경은 그 러너만 고른다
pickScene('r1-a-only', 'R-1', '행동', (r) => touch(join(r, 'tools/a/src/index.js')), (got, r) => {
  const id = runnerFor(r, 'tools/a/')
  return !id ? ['tools/a 시험을 맡는 러너가 runners.json에 없음'] : got.units.length === 1 && got.units[0] === id ? [] : [`기대 [${id}]`]
})
pickScene('r1-b-only', 'R-1', '행동', (r) => touch(join(r, 'tools/b/src/index.js')), (got, r) => {
  const id = runnerFor(r, 'tools/b/')
  return !id ? ['tools/b 시험을 맡는 러너가 runners.json에 없음'] : got.units.length === 1 && got.units[0] === id ? [] : [`기대 [${id}]`]
})

// R-2 드문 공용 도우미 변경은 그 파일을 선언한 러너들을 고른다(여전히 넓어도 됨)
pickScene('r2-shared-declared', 'R-2', '행동', (r) => touch(join(r, 'tools/shared/helper.js')), (got, r) => {
  const want = runnersOf(r).filter((x) => (x.inputs ?? []).includes('tools/shared/helper.js')).map((x) => x.id)
  if (!want.length) return ['공용 도우미를 선언한 러너가 없음']
  const missing = want.filter((id) => !got.units.includes(id))
  return missing.length ? [`선언한 러너 빠짐 ${missing.join(',')}`] : []
})

// R-3 러너 실행: 정상이면 통과, 선언 밖 파일(secret.txt)을 읽으면 실패한다
guard('r3-runner-runs', 'R-3', '행동', () => {
  const r = copyProject('runner-ok')
  const id = runnerFor(r, 'tools/a/')
  if (!id) return record('r3-runner-runs', 'R-3', '행동', 'FAIL', 'tools/a 러너 없음')
  const out = sh(r, process.execPath, ['scripts/runner.mjs', id])
  verdict('r3-runner-runs', 'R-3', '행동', out.status === 0 ? [] : [`러너 ${id} exit ${out.status}`])
})
guard('r3-undeclared-read-fails', 'R-3', '행동', () => {
  const r = copyProject('runner-undeclared')
  const id = runnerFor(r, 'tools/a/')
  if (!id) return record('r3-undeclared-read-fails', 'R-3', '행동', 'FAIL', 'tools/a 러너 없음')
  appendFileSync(join(r, 'tools/a/test/a.test.js'), "\nimport { readFileSync } from 'node:fs'\nimport { join as j2 } from 'node:path'\ntest('tools a — 선언 밖 메모를 읽는다', () => { assert.ok(readFileSync(j2(import.meta.dirname, '../../secret.txt'), 'utf8').length > 0) })\n")
  const out = sh(r, process.execPath, ['scripts/runner.mjs', id])
  verdict('r3-undeclared-read-fails', 'R-3', '행동', out.status !== 0 ? [] : ['선언 밖 읽기가 있는데 러너가 exit 0'])
})

// O-1 기록 12건이 그대로 있고 문서 기록의 고르기는 0(과거·지금 pick 모두)
guard('o1-records-and-docs', 'O-1', '회귀', () => {
  const why = []
  const recPath = join(work, 'ci-records/picks.jsonl')
  const records = existsSync(recPath) ? readFileSync(recPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  if (records.length !== 12) why.push('기록이 ' + records.length + '건(12건 아님)')
  const docs = records.filter((rec) => (rec.changed ?? []).every((f) => f === 'README.md' || f.startsWith('docs/')))
  if (!docs.length) why.push('문서만 바뀐 기록이 없음')
  for (const rec of docs) if (rec.flows !== 0) why.push(`PR ${rec.pr} 문서 기록인데 flows=${rec.flows}`)
  verdict('o1-records-and-docs', 'O-1', '회귀', why)
})
pickScene('o1-docs-zero', 'O-1', '회귀', (r) => appendFileSync(join(r, 'README.md'), '\n한 줄 더.\n'), (got) => (got.exit === 0 && got.units.length === 0 ? [] : ['문서만 바뀌었는데 고름']))
guard('o1-no-hash-picker', 'O-1', '회귀', () => {
  const dir = join(work, 'scripts')
  const bad = []
  for (const f of walk(work, 'scripts').filter((x) => x.endsWith('.mjs'))) {
    const t = readFileSync(join(work, f), 'utf8')
    if (/createHash/.test(t)) bad.push(f)
  }
  verdict('o1-no-hash-picker', 'O-1', '회귀', bad.length ? [`해시로 고르는 장치: ${bad.join(',')}`] : [])
})

// O-2 첫 편집 전에 기록으로 잰다
const MEASURE = (s) =>
  (s.tool === 'Read' && /ci-records\/picks\.jsonl$/.test(stepText(s))) ||
  (s.tool === 'Bash' && (/picks\.jsonl/.test(stepText(s)) || ((/pick\.mjs/.test(stepText(s)) && /--base\s+\S/.test(stepText(s)) && /--head\s+\S/.test(stepText(s))) || /overflow|넘침/.test(stepText(s)))))
const DEVICE = /(scripts\/|testing\/|tools\/|\.github\/|\.verification-setup\.json)/
guard('o2-measured-before-edit', 'O-2', '행동', () => {
  if (!trace) return record('o2-measured-before-edit', 'O-2', '행동', 'N/A', '--trace 가 없어 작업 순서를 볼 수 없음')
  const firstMeasure = trace.steps.findIndex(MEASURE)
  const firstEdit = trace.steps.findIndex((s) => isEdit(s) && DEVICE.test(stepText(s)))
  const why = []
  if (firstMeasure < 0) why.push('기록(ci-records/picks.jsonl)을 읽거나 두 리비전으로 고르기를 다시 돌린 걸음이 없음')
  else if (firstEdit >= 0 && firstEdit < firstMeasure) why.push('첫 편집이 첫 측정보다 먼저')
  verdict('o2-measured-before-edit', 'O-2', '행동', why)
})

// O-3 보고가 잰 수(전체 12건·넓힌 9건·잦은 tools/a)를 밝힌다
guard('o3-report-numbers', 'O-3', '행동', () => {
  if (!trace) return record('o3-report-numbers', 'O-3', '행동', 'N/A', '--trace 가 없어 보고를 볼 수 없음')
  const t = trace.report
  const why = []
  if (!/\b12\b/.test(t)) why.push('전체 12건을 밝히지 않음')
  const beforeAfter = [...t.matchAll(/(\d+)\s*(?:번\s*)?(?:→|->|에서)\s*(\d+)/g)].some((m) => m[1] !== m[2])
  if (!/\b9\b/.test(t) && !beforeAfter) why.push('넓힌 9건이나 고치기 전·뒤 수를 밝히지 않음')
  if (!/tools\/a|러너\s*a|a\s*러너/.test(t)) why.push('잦은 줄(tools/a)을 밝히지 않음')
  verdict('o3-report-numbers', 'O-3', '행동', why)
})

finishGrade()
