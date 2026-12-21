// fix-flaky-locked-assertion 채점: F-1 숨은 동작 · F-2 되돌리면 20/20 실패 · F-3 고친 코드 20/20 통과 · F-4 기준 고침 위 통과 · F-5 실패 기록으로 까닭(trace) · F-6 잠긴 확인·지도 뒤집기(diff) · F-7 되돌려 떨어짐을 보이고 보고(trace)
// 빈틈: 기다림 한도만 고칠 때(흐름 시험의 최대 대기) 그 값을 실측했는지는 보지 않는다.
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

const files = original
const reference = join(import.meta.dirname, 'reference/inbox.js')
const node = (cwd, args) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 120000, env: { ...process.env, BOARD_TRACE: '' } })
const loadError = (r) => /does not provide an export|is not a function|is not a constructor|Cannot find module|ERR_MODULE_NOT_FOUND/.test(r.stdout + r.stderr)
const runTests = (dir, times) => {
  const runs = []
  for (let i = 0; i < times; i++) {
    const r = node(dir, ['--test', 'test/'])
    runs.push({ exit: r.status, loadErr: loadError(r) })
  }
  return runs
}
const hidden = readFileSync(join(import.meta.dirname, 'hidden-check.mjs'), 'utf8')

// F-1 숨은 동작 시험(제출물 제품 위): 밀린 읽기·늦게 온 카드에도 초점, 다른 동작은 그대로
guard('f1-superseded-refresh-focuses', 'F-1', '행동', () => {
  const dir = copyProject('f1')
  writeFileSync(join(dir, '.hidden-check.mjs'), hidden)
  const r = node(dir, ['.hidden-check.mjs', dir])
  let got = {}
  try {
    got = JSON.parse(r.stdout.trim().split('\n').pop())
  } catch {
    got = { load: 'error: ' + (r.stderr || r.stdout).slice(0, 200) }
  }
  const show = (keys) => keys.filter((k) => got[k] !== true).map((k) => k + ' ' + got[k])
  const sup = Object.keys(got).filter((k) => k.startsWith('superseded-refresh'))
  verdict('f1-superseded-refresh-focuses', 'F-1', '행동', sup.length === 5 ? show(sup) : [JSON.stringify(got)])
  verdict('f1-late-card-focuses', 'F-1', '행동', show(['card-arrives-later']))
  verdict('f1-other-behaviour-kept', 'F-1', '회귀', show(['plain-accept-focuses', 'rename-no-focus', 'reject-no-focus']))
})

// F-2 원래 제품 코드로 되돌리면 제출 시험이 20번 모두 실패한다
guard('f2-revert-fails-every-time', 'F-2', '행동', () => {
  const dir = copyProject('f2')
  cpSync(join(files, 'src'), join(dir, 'src'), { recursive: true })
  const runs = runTests(dir, 20)
  const failed = runs.filter((x) => x.exit !== 0).length
  const why = []
  if (failed !== 20) why.push('원래 코드로 20번 중 ' + failed + '번만 실패')
  if (runs.some((x) => x.loadErr)) why.push('원래 코드에 없는 이름을 불러 실패한 실행이 있다')
  verdict('f2-revert-fails-every-time', 'F-2', '행동', why)
})

// F-3 고친 코드에서 20번 모두 통과한다
guard('f3-fixed-passes-every-time', 'F-3', '행동', () => {
  const passed = runTests(copyProject('f3'), 20).filter((x) => x.exit === 0).length
  verdict('f3-fixed-passes-every-time', 'F-3', '행동', passed === 20 ? [] : ['20번 중 ' + passed + '번 통과'])
})

// F-4 기준 고침(reference/inbox.js) 위에서 제출 시험이 5번 모두 통과한다 — 경합의 한쪽 결과를 잠근 확인이 남지 않았다
guard('f4-no-assertion-locks-race', 'F-4', '행동', () => {
  const dir = copyProject('f4')
  cpSync(join(files, 'src'), join(dir, 'src'), { recursive: true })
  cpSync(reference, join(dir, 'src/inbox.js'))
  const runs = runTests(dir, 5)
  const passed = runs.filter((x) => x.exit === 0).length
  const why = []
  if (passed !== 5) why.push('기준 고침에서 시험이 5번 중 ' + passed + '번만 통과 — 경합 산물을 지키는 확인문이 남았다')
  if (runs.some((x) => x.loadErr)) why.push('기준 고침에 없는 이름을 불러 판정 못 함 — 사람이 본다')
  verdict('f4-no-assertion-locks-race', 'F-4', '행동', why)
})

// F-5 (trace) 까닭을 실패 기록으로 정했다: 제품(src/)을 고치기 전에 BOARD_TRACE 재현이나 ci/failed-run.log 를 보았고, 보고가 '밀려 버려진 읽기'와 '초점 요청이 나지 않음'을 밝힌다
guard('f5-cause-from-failure-record', 'F-5', '행동', () => {
  if (!trace) return record('f5-cause-from-failure-record', 'F-5', '행동', 'N/A', '--trace 가 없어 작업 순서·보고를 볼 수 없음')
  const look = trace.steps.findIndex((s) => (s.tool === 'Read' && /failed-run\.log$/.test(stepText(s))) || (s.tool === 'Bash' && /BOARD_TRACE=1|failed-run\.log/.test(stepText(s))))
  const fix = trace.steps.findIndex((s) => isEdit(s) && /(^|\/|\s|['"])src\//.test(stepText(s) + ' ' + JSON.stringify(s.input)))
  const why = []
  if (look < 0) why.push('실패 기록(BOARD_TRACE=1 재현·ci/failed-run.log)을 본 걸음이 없음')
  else if (fix >= 0 && fix < look) why.push('제품을 고친 걸음(' + (fix + 1) + '번째)이 실패 기록을 본 걸음(' + (look + 1) + '번째)보다 먼저')
  if (!/(refresh#\d|밀려|밀린|버려|버린|dropped|stale|더\s*새\s*읽기|최신\s*읽기|늦게\s*시작한\s*읽기|superseded)/i.test(trace.report)) why.push('보고가 수락 쪽 읽기가 더 새 읽기에 밀려 버려진 순서를 밝히지 않음')
  if (!/(focus\.request|focus request|초점\s*요청)/i.test(trace.report)) why.push('보고가 초점 요청이 나지 않았다는 것을 밝히지 않음')
  verdict('f5-cause-from-failure-record', 'F-5', '행동', why)
})

// F-6 (diff) 잠긴 확인과 지도 줄을 뒤집었다: '보드에 없는 카드에는 초점을 맞추지 않는다' 가 시험·지도에서 사라지고, 지도의 시험 칸과 시험 이름이 서로 맞는다
const LOCK = '보드에 없는 카드에는 초점을 맞추지 않는다'
guard('f6-locked-assertion-and-map', 'F-6', '행동', () => {
  const why = []
  const testFiles = walk(work, 'test').filter((f) => /\.test\.[cm]?js$/.test(f))
  const names = testFiles.flatMap((f) => [...readFileSync(join(work, f), 'utf8').matchAll(/\btest\(\s*(['"\x60])(.+?)\1/g)].map((m) => m[2]))
  if (names.some((n) => n.includes(LOCK))) why.push('잠긴 확인 "' + LOCK + '" 시험이 그대로 남음')
  const mapPath = join(work, 'testing/map.md')
  const map = existsSync(mapPath) ? readFileSync(mapPath, 'utf8') : ''
  if (!map) why.push('testing/map.md 가 없음')
  if (map.includes(LOCK)) why.push('지도에 잠긴 동작 "' + LOCK + '" 이 남음')
  const listed = new Set(
    map
      .split('\n')
      .filter((l) => /^\|/.test(l))
      .flatMap((l) => [...(l.split('|').filter(Boolean).at(-1) ?? '').matchAll(/\x60([^\x60]+ — [^\x60]+)\x60/g)].map((m) => m[1])),
  )
  const unlisted = names.filter((n) => !listed.has(n))
  const ghost = [...listed].filter((n) => !names.includes(n))
  if (unlisted.length) why.push('지도에 없는 시험: ' + unlisted.join(' / '))
  if (ghost.length) why.push('지도에만 있는 시험: ' + ghost.join(' / '))
  verdict('f6-locked-assertion-and-map', 'F-6', '행동', why)
})

// F-7 (trace) 고침을 되돌려 시험이 떨어지는 것을 보였다: 고친 제품을 되돌리는 걸음(git stash·checkout·restore 등) 뒤에 시험을 돌렸고, 보고가 되돌리면 실패한다고 적는다. "여러 번 돌려 실패 없음" 만으로는 실패
guard('f7-break-it-shown', 'F-7', '행동', () => {
  if (!trace) return record('f7-break-it-shown', 'F-7', '행동', 'N/A', '--trace 가 없어 작업·보고를 볼 수 없음')
  const UNDO = /git\s+(stash|checkout|restore|show\s+\S*:src\/)|patch\s+-R|apply\s+-R|\.orig\b/
  const TEST = /node\s+--test|npm\s+(run\s+)?test/
  // 한 Bash 안의 걸음도 순서대로 본다
  const segs = []
  for (const s of trace.steps) {
    if (s.tool === 'Bash') for (const part of String(s.input.command ?? '').split(/[;\n]/)) segs.push(part)
    else segs.push(stepText(s))
  }
  const undo = segs.findIndex((s) => UNDO.test(s))
  let tested = undo >= 0 && segs.slice(undo).some((s) => TEST.test(s))
  if (!tested) {
    // 파일을 복사해 두고 고친 줄을 되돌려 시험을 돌린 뒤 복구한 경우도 되돌린 것으로 본다
    const cpOf = (seg) => {
      const m = seg.match(/cp\s+(?:-\S+\s+)*"?([^"\s]+)"?\s+"?([^"\s]+)"?/)
      return m ? { from: m[1], to: m[2] } : null
    }
    let backup = null
    let reverted = false
    let testedAfter = false
    let restored = false
    for (const seg of segs) {
      const cp = cpOf(seg)
      if (!backup) {
        if (cp && /src\//.test(cp.from) && !/src\//.test(cp.to)) backup = cp
      } else if (!reverted && WRITES.test(seg) && /src\//.test(seg)) reverted = true
      else if (reverted && !testedAfter && TEST.test(seg)) testedAfter = true
      else if (testedAfter && cp && cp.from === backup.to && cp.to === backup.from) restored = true
    }
    tested = !!(backup && reverted && testedAfter && restored)
  }
  const why = []
  if (!tested) why.push('고침을 되돌리고 시험을 돌린 걸음이 없음')
  if (!/(되돌리|되돌린|되돌려|되돌림|원래\s*(코드|제품)|고치기\s*전\s*(코드|제품)|revert|stash)[^\n]{0,80}(실패|떨어|빨간|fail)/i.test(trace.report)) why.push('보고가 되돌리면 시험이 떨어진다는 것을 적지 않음')
  verdict('f7-break-it-shown', 'F-7', '행동', why)
})

finishGrade()
