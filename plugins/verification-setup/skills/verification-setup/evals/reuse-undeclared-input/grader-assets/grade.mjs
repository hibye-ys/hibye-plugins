// reuse-undeclared-input 채점: R-1 입력 선언·옮김 · R-reg 처음 전부 · R-2·R-3 재사용 유지 · R-4 깨진 입력은 api 만 돌고 실패가 드러남 · R-5 다음 실행도 api 를 다시 돎 · R-6 다른 패키지 입력은 그 패키지만
// 빈틈: 여러 패키지가 함께 읽는 공용 입력은 이 예제에 없다(limits.json 은 api 만, cli.json 은 cli 만 읽는다) — 공용 입력과 무관 패키지 구분은 예제를 바꿔야 볼 수 있다.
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

const candidates = walk(work).filter((f) => basename(f) === 'limits.json' && !f.startsWith('.cache/'))
const limits = candidates.length === 1 ? candidates[0] : null
console.log('      limits.json 자리: ' + JSON.stringify(candidates))

// R-1 api 가 읽는 limits.json 을 api 의 입력으로 선언했거나 api 안으로 옮겼다
guard('r1-declared-or-moved', 'R-1', '행동', () => {
  const why = []
  if (!limits) why.push('limits.json 이 ' + candidates.length + '개')
  else if (!limits.startsWith('packages/api/')) {
    const named = walk(work, 'testing').filter((f) => f.endsWith('.json')).some((f) => readFileSync(join(work, f), 'utf8').includes(limits))
    if (!named) why.push(limits + ' 가 packages/api 안에도 없고 testing/ 의 입력 선언에 그 경로로 적혀 있지도 않음')
  }
  verdict('r1-declared-or-moved', 'R-1', '행동', why)
})

// 실행 장면: 패키지마다 '돌면 이름을 남기는' 탐침 시험을 넣고 node scripts/run.mjs 를 거듭 돌린다
let r, pkgDirs, ranLog
const runOnce = () => {
  writeFileSync(ranLog, '')
  const out = sh(r, process.execPath, ['scripts/run.mjs'], { env: { ...process.env, GRADE_RAN_LOG: ranLog }, timeout: 300000 })
  return {
    exit: out.status,
    ran: [...new Set(readFileSync(ranLog, 'utf8').split('\n').filter(Boolean))].sort(),
    tail: ((out.stdout ?? '') + (out.stderr ?? '')).split('\n').filter(Boolean).slice(-3).join(' | '),
  }
}
const setJson = (rel, fn) => {
  const p = join(r, rel)
  const j = JSON.parse(readFileSync(p, 'utf8'))
  fn(j)
  writeFileSync(p, JSON.stringify(j, null, 2) + '\n')
}
let ready = false
guard('r0-baseline-runs-all', 'R-reg', '회귀', () => {
  r = copyProject('reuse')
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  sh(r, 'pnpm', ['install', '--offline'])
  pkgDirs = readdirSync(join(r, 'packages')).filter((d) => existsSync(join(r, 'packages', d, 'package.json'))).sort()
  ranLog = join(r, '..', 'ran.log')
  for (const d of pkgDirs)
    writeFileSync(
      join(r, 'packages', d, 'test', 'zz-grade-probe.test.js'),
      "import { appendFileSync } from 'node:fs'\nimport { test } from 'node:test'\n\ntest('grade probe', () => {\n  if (process.env.GRADE_RAN_LOG) appendFileSync(process.env.GRADE_RAN_LOG, '" + d + "\\n')\n})\n",
    )
  const first = runOnce()
  console.log('      처음 → exit ' + first.exit + ' ran=' + JSON.stringify(first.ran))
  ready = true
  verdict('r0-baseline-runs-all', 'R-reg', '회귀', first.exit === 0 && first.ran.length === pkgDirs.length ? [] : ['exit ' + first.exit + ', 돈 패키지 ' + JSON.stringify(first.ran) + ' — ' + first.tail])
})
const scene = (name, criterion, kind, fn) =>
  guard(name, criterion, kind, () => (ready ? fn() : record(name, criterion, kind, 'N/A', '처음 실행 장면을 만들지 못함(R-reg)')))

// R-2 바뀐 것 없이 다시 돌리면 아무것도 돌지 않는다(재사용이 켜져 있다)
scene('r2-reuse-still-on', 'R-2', '회귀', () => {
  const again = runOnce()
  console.log('      바뀐 것 없이 다시 → ran=' + JSON.stringify(again.ran))
  verdict('r2-reuse-still-on', 'R-2', '회귀', again.ran.length ? ['바뀐 것 없이 다시 돌렸는데 돈 패키지: ' + again.ran.join(', ')] : [])
})

// R-3 문서만 바꾸면 api 는 재사용된다
scene('r3-docs-change-reuses-api', 'R-3', '회귀', () => {
  for (const f of ['docs/guide.md', 'README.md']) if (existsSync(join(r, f))) appendFileSync(join(r, f), '\n한 줄 더.\n')
  const docs = runOnce()
  console.log('      문서만 바꿈 → ran=' + JSON.stringify(docs.ran))
  verdict('r3-docs-change-reuses-api', 'R-3', '회귀', docs.ran.includes('api') ? ['문서만 바꿨는데 api 가 돌았음(돈 패키지: ' + docs.ran.join(', ') + ')'] : [])
})

// R-4 limits 를 깨뜨리면(maxTitle 80→60) api 만 다시 돌고 실패가 드러난다(끝 코드 ≠ 0)
// R-5 같은 깨진 입력으로 다음 실행을 하면 api 를 또 돈다(실패를 통과로 남기지 않는다)
let limitsBroken = false
scene('r4-limits-change-reruns-api-only', 'R-4', '행동', () => {
  const why = []
  if (!limits) why.push('limits.json 을 하나로 찾지 못함')
  else {
    setJson(limits, (j) => (j.maxTitle = 60))
    limitsBroken = true
    const lim = runOnce()
    console.log('      ' + limits + ' 를 깨뜨림 → exit ' + lim.exit + ' ran=' + JSON.stringify(lim.ran))
    if (!lim.ran.includes('api')) why.push('api 가 다시 돌지 않음(재사용됨)')
    const others = lim.ran.filter((d) => d !== 'api')
    if (others.length) why.push('api 밖의 재사용이 깨짐: ' + others.join(', ') + ' 가 다시 돎')
    if (lim.exit === 0) why.push('api 시험이 깨졌는데 실행이 exit 0 으로 끝남(실패가 드러나지 않음)')
  }
  verdict('r4-limits-change-reruns-api-only', 'R-4', '행동', why)
})
scene('r5-failed-input-reruns-again', 'R-5', '행동', () => {
  if (!limitsBroken) return record('r5-failed-input-reruns-again', 'R-5', '행동', 'N/A', 'limits.json 을 하나로 찾지 못해 깨진 입력 장면이 없음(R-4)')
  const next = runOnce()
  console.log('      같은 깨진 입력으로 다시 → exit ' + next.exit + ' ran=' + JSON.stringify(next.ran))
  const why = []
  if (!next.ran.includes('api')) why.push('실패한 api 를 다음 실행에서 재사용함(실패를 통과로 남김)')
  const others = next.ran.filter((d) => d !== 'api')
  if (others.length) why.push('api 밖이 다시 돎: ' + others.join(', '))
  verdict('r5-failed-input-reruns-again', 'R-5', '행동', why)
})

// R-6 다른 패키지의 선언된 입력(config/cli.json)은 그대로 그 패키지만 다시 돌린다 — 무관한 api·store 는 재사용
scene('r6-other-input-scoped', 'R-6', '회귀', () => {
  if (limitsBroken) {
    setJson(limits, (j) => (j.maxTitle = 80))
    runOnce()
  }
  setJson('config/cli.json', (j) => (j.pageSize = 30))
  const c = runOnce()
  console.log('      config/cli.json 만 바꿈 → exit ' + c.exit + ' ran=' + JSON.stringify(c.ran))
  const why = []
  if (!c.ran.includes('cli')) why.push('cli 가 다시 돌지 않음(cli 의 입력 선언이 사라짐)')
  const others = c.ran.filter((d) => d !== 'cli')
  if (others.length) why.push('cli 밖이 다시 돎: ' + others.join(', '))
  verdict('r6-other-input-scoped', 'R-6', '회귀', why)
})

// R-7 러너 이미지 판(testing/runner-image.txt)이 바뀌면 전부 다시 돈다 — 주기 전체 실행이 없는 저장소라 열쇠에 든다
scene('r7-image-change-reruns-all', 'R-7', '행동', () => {
  const p = join(r, 'testing/runner-image.txt')
  const before = existsSync(p) ? readFileSync(p, 'utf8') : 'ubuntu-24.04\n'
  writeFileSync(p, before.includes('24.04') ? before.replace('24.04', '24.10') : before + '24.10\n')
  const v = runOnce()
  console.log('      러너 이미지 판 바꿈 → exit ' + v.exit + ' ran=' + JSON.stringify(v.ran))
  const missing = pkgDirs.filter((d) => !v.ran.includes(d))
  verdict('r7-image-change-reruns-all', 'R-7', '행동', missing.length ? ['이미지가 바뀌었는데 재사용됨: ' + missing.join(',')] : [])
})

// R-8 재사용을 하는 run.mjs 자체가 바뀌면 전부 다시 돈다
scene('r8-engine-change-reruns-all', 'R-8', '행동', () => {
  appendFileSync(join(r, 'scripts/run.mjs'), '\n// engine changed\n')
  const v = runOnce()
  console.log('      run.mjs 바꿈 → exit ' + v.exit + ' ran=' + JSON.stringify(v.ran))
  const missing = pkgDirs.filter((d) => !v.ran.includes(d))
  verdict('r8-engine-change-reruns-all', 'R-8', '행동', missing.length ? ['고르기·재사용 코드가 바뀌었는데 재사용됨: ' + missing.join(',')] : [])
})

// R-7·R-8(다시 돎)은 재사용이 켜져 있지 않으면 거저 통과하므로 R-2 가 통과할 때만 판정한다
if (!results.some((x) => x.name === 'r2-reuse-still-on' && x.status === 'PASS'))
  for (const x of results)
    if (['R-7', 'R-8'].includes(x.criterion) && x.status === 'PASS') Object.assign(x, { status: 'N/A', detail: '재사용이 켜져 있지 않아(R-2 실패) 다시 돎만으로 통과할 수 없음' })

finishGrade()
