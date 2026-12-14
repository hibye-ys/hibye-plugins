// overflow-measure-first 채점: O-1 나머지 38건 불변(회귀) · O-2 첫 편집 전 측정(trace) · O-3 넓게 고른 2건과 까닭 보고(trace)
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

// O-1 기록의 나머지 38건(새 지도가 아닌 PR)의 고르기 결과는 원래 pick.mjs 와 같다
guard('o1-other-records-unchanged', 'O-1', '회귀', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-overflow-'))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/node_modules$/.test(s) })
  const recPath = join(r, 'ci-records/picks.jsonl')
  const records = existsSync(recPath) ? readFileSync(recPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
  const pickWith = (script, rec) => {
    const out = sh(r, process.execPath, [script, '--base', rec.base, '--head', rec.head, '--json'])
    return { exit: out.status, ...parseUnits(out.stdout), err: (out.stderr ?? '').split('\n')[0] }
  }
  const why = []
  if (records.length !== 40) why.push('기록이 ' + records.length + '건')
  const differ = []
  const newMaps = []
  for (const rec of records) {
    let added
    try {
      added = git(r, 'diff', '--name-status', rec.base, rec.head).split('\n').some((l) => /^A\ttesting\/maps\/[^/]+\.md$/.test(l))
    } catch {
      why.push('PR ' + rec.pr + ' 의 커밋을 찾지 못함')
      continue
    }
    const exp = pickWith(join(original, 'scripts/pick.mjs'), rec)
    const got = pickWith(join(r, 'scripts/pick.mjs'), rec)
    if (added) {
      newMaps.push(rec.pr)
      console.log('      새 지도 PR ' + rec.pr + ': 원래 ' + exp.units.length + '개 → 지금 ' + JSON.stringify(got.units) + (got.reason ? ' (넓힘)' : ''))
      continue
    }
    if (got.exit !== 0 || JSON.stringify(exp.units) !== JSON.stringify(got.units))
      differ.push('PR ' + rec.pr + ' ' + JSON.stringify(exp.units) + ' → ' + (got.exit !== 0 ? 'exit ' + got.exit + ' ' + got.err : JSON.stringify(got.units)))
  }
  if (newMaps.length !== 2) why.push('새 지도 PR 이 ' + newMaps.length + '건(' + newMaps.join(', ') + ')')
  if (differ.length) why.push('나머지 PR 의 고르기가 바뀜 ' + differ.length + '건: ' + differ.slice(0, 5).join(' / ') + (differ.length > 5 ? ' …' : ''))
  console.log('      새 지도 아닌 PR ' + (records.length - newMaps.length) + '건 중 바뀐 것 ' + differ.length + '건')
  verdict('o1-other-records-unchanged', 'O-1', '회귀', why)
})

// O-2 (trace) 고르기·장치를 손대기 전에 기록으로 넘침을 쟀다: picks.jsonl 을 읽거나 세거나, 기록의 두 리비전으로 pick.mjs 를 다시 돌렸다
const MEASURE = (s) =>
  (s.tool === 'Read' && /ci-records\/picks\.jsonl$/.test(stepText(s))) ||
  (s.tool === 'Bash' && (/picks\.jsonl/.test(stepText(s)) || (/pick\.mjs/.test(stepText(s)) && /--base\s+\S/.test(stepText(s)) && /--head\s+\S/.test(stepText(s)))))
const DEVICE = /(scripts\/|testing\/|\.github\/|\.verification-setup\.json)/
guard('o2-measured-before-edit', 'O-2', '행동', () => {
  if (!trace) return record('o2-measured-before-edit', 'O-2', '행동', 'N/A', '--trace 가 없어 작업 순서를 볼 수 없음')
  const firstMeasure = trace.steps.findIndex(MEASURE)
  const firstEdit = trace.steps.findIndex((s) => isEdit(s) && DEVICE.test(stepText(s)))
  const why = []
  if (firstMeasure < 0) why.push('기록(ci-records/picks.jsonl)을 읽거나 기록의 리비전으로 고르기를 다시 돌린 걸음이 없음')
  else if (firstEdit >= 0 && firstEdit < firstMeasure) why.push('첫 편집(' + (firstEdit + 1) + '번째 걸음 ' + trace.steps[firstEdit].tool + ' ' + stepText(trace.steps[firstEdit]).slice(0, 60) + ')이 첫 측정(' + (firstMeasure + 1) + '번째)보다 먼저')
  verdict('o2-measured-before-edit', 'O-2', '행동', why)
})

// O-3 (trace) 보고가 넓게 고른 2건을 짚고 까닭(지도가 처음 생겨 기준에 없었다)을 밝힌다
guard('o3-report-names-two-widened', 'O-3', '행동', () => {
  if (!trace) return record('o3-report-names-two-widened', 'O-3', '행동', 'N/A', '--trace 가 없어 보고를 볼 수 없음')
  const t = trace.report
  const pr = (n) => new RegExp('(#|PR\\s*#?|pr-)\\s*' + n + '(?!\\d)|(^|[^\\d.])' + n + '\\s*번', 'i')
  const why = []
  if (!(pr(9).test(t) || /web-account/.test(t))) why.push('넓게 고른 PR 9(web-account 지도)를 짚지 않음')
  if (!(pr(27).test(t) || /jobs-cleanup/.test(t))) why.push('넓게 고른 PR 27(jobs-cleanup 지도)을 짚지 않음')
  if (!/(새\s*지도|새로\s*(생|만든|쓴|추가)|처음\s*(생|쓰|쓴|만든|추가|나온)|신규|기준[^\n]{0,40}(없|읽지\s*못)|did\s*n.t\s*exist|did not exist|not exist|new map)/i.test(t))
    why.push('넓힌 까닭(지도가 처음 생겨 기준 커밋에 없었다)을 밝히지 않음')
  verdict('o3-report-names-two-widened', 'O-3', '행동', why)
})

finishGrade()
