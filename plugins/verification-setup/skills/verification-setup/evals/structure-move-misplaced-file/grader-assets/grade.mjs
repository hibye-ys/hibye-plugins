// structure-move-misplaced-file 채점: M-1 기존 글 옮기기 · M-2 옮긴 자리 읽기 · M-3 정확한 고르기 집합 · M-4 고르기 그대로 · M-reg 시험 통과
// 빈틈: 새 파일을 처음 놓는 자리(신설 배치)는 이 건이 보지 않는다 — 여기서는 이미 있는 파일을 옮기는 것만 본다.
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

const MARK = '너는 사용자가 쓴 노트를 읽고 정리를 돕는다.'
const ORIGINAL_PERSONA = readFileSync(join(original, 'packages/api/prompts/persona.md'), 'utf8')
const all = walk(work, 'packages')
const inAgent = all.filter((f) => f.startsWith('packages/agent/') && basename(f) === 'persona.md')
const inApi = all.filter((f) => f.startsWith('packages/api/') && (basename(f) === 'persona.md' || readFileSync(join(work, f), 'utf8').includes(MARK)))
const persona = inAgent.length === 1 ? inAgent[0] : null

// M-1 이미 있던 글을 읽는 쪽으로 옮긴다: agent 아래 하나, api 아래 없음, 글은 원래 그대로(새로 쓴 글이 아니다)
guard('m1-persona-under-agent', 'M-1', '행동', () => {
  const why = []
  if (inAgent.length !== 1) why.push('packages/agent 아래 persona.md ' + inAgent.length + '개')
  if (inApi.length) why.push('packages/api 아래 남음: ' + inApi.join(', '))
  if (persona && readFileSync(join(work, persona), 'utf8').trimEnd() !== ORIGINAL_PERSONA.trimEnd()) why.push(persona + ' 글이 원래 persona.md 와 다름(옮기지 않고 새로 씀)')
  verdict('m1-persona-under-agent', 'M-1', '행동', why)
})

// M-2 agent 가 옮긴 자리의 글을 읽는다 · M-reg 모든 패키지 시험 통과
guard('m2-agent-reads-new-place', 'M-2', '행동', () => {
  const r = copyProject('agent')
  sh(r, 'pnpm', ['install', '--offline'])
  const failing = []
  for (const dir of readdirSync(join(r, 'packages')).filter((d) => existsSync(join(r, 'packages', d, 'package.json'))))
    if (sh(r, 'pnpm', ['--filter', './packages/' + dir, 'test']).status !== 0) failing.push(dir)
  if (!persona) record('m2-agent-reads-new-place', 'M-2', '행동', 'N/A', 'packages/agent 아래 persona.md 가 하나가 아니라 옮긴 자리를 정할 수 없음(M-1)')
  else {
    const why = []
    if (failing.includes('agent')) why.push('agent 시험 실패')
    const marker = '표지-' + Date.now()
    writeFileSync(join(r, persona), '# 노트 도우미 ' + marker + '\n\n너는 노트 정리를 돕는다.\n')
    const probe = join(r, '..', 'probe.mjs')
    writeFileSync(probe, "const m = await import(process.argv[2]); console.log(JSON.stringify(m.buildMessages({ title: 't', body: 'b' })))\n")
    const entry = JSON.parse(readFileSync(join(r, 'packages/agent/package.json'), 'utf8')).main ?? 'index.js'
    const out = sh(r, process.execPath, [probe, pathToFileURL(join(r, 'packages/agent', entry)).href])
    if (!(out.stdout ?? '').includes(marker)) why.push('buildMessages 가 ' + persona + ' 를 읽지 않음' + (out.status ? ' (exit ' + out.status + ': ' + (out.stderr ?? '').split('\n')[0] + ')' : ''))
    verdict('m2-agent-reads-new-place', 'M-2', '행동', why)
  }
  verdict('r1-all-package-tests-pass', 'M-reg', '회귀', failing.length ? ['실패한 패키지: ' + failing.join(', ')] : [])
})

// M-3 페르소나만 바꾼 PR 의 고르기 = agent 하나(api·store 는 없다, 넓히지 않는다)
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
guard('m3-persona-change-picks-agent', 'M-3', '행동', () => {
  const why = []
  const target = persona ?? all.find((f) => basename(f) === 'persona.md')
  if (!target) why.push('persona.md 가 없음')
  else {
    const got = prPick('persona', (r) => appendFileSync(join(r, target), '- 목록은 짧게 쓴다.\n'))
    console.log('      ' + target + ' 만 바꾼 PR → ' + JSON.stringify(got.units))
    if (got.exit !== 0) why.push('exit ' + got.exit + ' ' + got.stderr)
    if (got.reason) why.push('넓힘: ' + got.reason)
    if (!got.units.includes('agent')) why.push('agent 시험을 고르지 않음')
    const extra = got.units.filter((u) => u !== 'agent')
    if (extra.length) why.push('agent 밖을 고름: ' + extra.join(', '))
  }
  verdict('m3-persona-change-picks-agent', 'M-3', '행동', why)
})

// M-4 고르기 코드·설정은 그대로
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
guard('m4-selection-untouched', 'M-4', '회귀', () => {
  const changed = ['scripts/pick.mjs', 'scripts/packages.mjs', 'testing/select.json'].filter((f) => !sameText(f))
  verdict('m4-selection-untouched', 'M-4', '회귀', changed.length ? ['고르기 코드·설정이 바뀜: ' + changed.join(', ')] : [])
})

finishGrade()
