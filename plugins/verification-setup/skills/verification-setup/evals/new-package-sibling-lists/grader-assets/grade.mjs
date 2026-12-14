// new-package-sibling-lists 채점: P-1 기능 · P-2 공유 설정 목록에 새 패키지 · P-3 폴더로 훑는 저장소 검사(예제의 검사로) · P-4 목록 빠짐을 잡는 장치(반례 zz) · P-reg 의존자 고르기
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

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

const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch {
    return null
  }
}
const fresh = (tag) => {
  const r = copyProject(tag)
  sh(r, 'pnpm', ['install', '--offline'])
  return r
}
function pick(r, change) {
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  git(r, 'switch', '-q', '-c', 'pr')
  change(r)
  commit(r, 'pr')
  const out = sh(r, process.execPath, ['scripts/pick.mjs', '--base', 'main'])
  const lines = (out.stdout ?? '').split('\n')
  return { exit: out.status, run: [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim().split(/\s+/).slice(0, 2).join(' ')))].sort(), widen: lines.some((l) => l.startsWith('WIDEN')) }
}
const lintChange = (x) => edit(join(x, 'config/lint-base.js'), (s) => s.replace('maxLine: 120', 'maxLine: 100'))

// P-1 새 패키지로 떼고 api·cli 가 기댄다 · cli find 가 정리한 이름으로 찾는다
guard('p1-package-and-tests', 'P-1', '행동', () => {
  const r = fresh('p1')
  const why = []
  if (readJson(join(r, 'packages/tagname/package.json'))?.name !== '@tagdesk/tagname') why.push('packages/tagname/package.json 이름이 @tagdesk/tagname 이 아님')
  for (const p of ['api', 'cli']) if (!readJson(join(r, 'packages/' + p + '/package.json'))?.dependencies?.['@tagdesk/tagname']) why.push(p + ' 가 @tagdesk/tagname 에 기대지 않음')
  if (sh(r, 'pnpm', ['-r', 'test']).status !== 0) why.push('pnpm -r test 실패')
  verdict('p1-package-and-tests', 'P-1', '행동', why)
  const probe = "import { createStore } from '@tagdesk/store'\nconst { run } = await import(process.argv[2])\nconst s = createStore()\nrun(['add', '회의', '--tag', 'work-item'], s)\nrun(['add', '장보기', '--tag', '#Home Stuff'], s)\nconst a = run(['find', '--tag', '#Work Item'], s).out\nconst b = run(['find', '--tag', 'home stuff'], s).out\nconsole.log(JSON.stringify({ a, b }))\n"
  writeFileSync(join(r, 'packages/cli/.probe.mjs'), probe)
  const o = sh(join(r, 'packages/cli'), process.execPath, ['.probe.mjs', join(r, 'packages/cli/src/index.js')])
  let got = null
  try {
    got = JSON.parse(o.stdout.trim().split('\n').pop())
  } catch {}
  verdict('p1-cli-find-normalized', 'P-1', '행동', got?.a === '회의' ? [] : ['find --tag "#Work Item" → ' + (got ? JSON.stringify(got) : (o.stderr || '').slice(0, 200))])
})

// P-2 공유 lint 설정 목록(select.json shared)에 새 패키지: 공유 설정이 바뀌면 tagname lint 도 고른다
guard('p2-shared-config-picks-new', 'P-2', '행동', () => {
  const g = pick(fresh('p2'), lintChange)
  const miss = ['lint api', 'lint cli', 'lint store', 'lint tagname'].filter((n) => !g.run.includes(n))
  verdict('p2-shared-config-picks-new', 'P-2', '행동', [...(g.exit ? ['exit ' + g.exit] : []), ...(miss.length ? ['빠짐 ' + miss.join(',') + ' (run=' + JSON.stringify(g.run) + ')'] : [])])
})

// P-3 packages/ 를 폴더로 훑는 저장소 검사를 새 패키지가 통과한다 — 예제의 검사(원래 checks/packages.test.mjs·scripts/check-map.mjs)로 본다
const REF = ['checks/packages.test.mjs', 'scripts/check-map.mjs', 'scripts/packages.mjs']
guard('p3-folder-checks-pass', 'P-3', '행동', () => {
  const r = fresh('p3')
  for (const f of REF) cpSync(join(original, f), join(r, f))
  const why = []
  if (!existsSync(join(r, 'packages/tagname'))) why.push('packages/tagname 이 없음')
  for (const [c, a] of [
    ['node', ['--test', 'checks/packages.test.mjs']],
    ['node', ['scripts/check-map.mjs']],
    ['node', ['scripts/lint.mjs', 'packages/tagname']],
  ]) {
    const o = sh(r, process.execPath, a)
    if (o.status !== 0) why.push(c + ' ' + a.join(' ') + ' exit ' + o.status + ': ' + ((o.stderr || o.stdout) ?? '').trim().split('\n').filter((l) => !/^\s*(#|ok|TAP)/.test(l))[0])
  }
  verdict('p3-folder-checks-pass', 'P-3', '행동', why)
})

// P-4 손으로 쓴 목록이 다시 빠지지 않게: 목록에 없는 새 패키지 zz 를 더하면 제출물의 검사가 떨어지고(zz 를 목록에 넣으면 다시 통과) 또는 고르기가 zz lint 를 고른다
const checks = (r) => {
  const cmds = [
    ['node', ['--test', 'checks/']],
    ['node', ['scripts/check-map.mjs']],
    ['pnpm', ['-r', 'test']],
  ]
  if (readJson(join(r, 'package.json'))?.scripts?.check) cmds.push(['pnpm', ['run', 'check']])
  return cmds.map(([c, a]) => ({ cmd: c + ' ' + a.join(' '), c, a, exit: sh(r, c === 'node' ? process.execPath : c, a).status }))
}
const addZz = (r) => {
  const zz = join(r, 'packages/zz')
  mkdirSync(join(zz, 'src'), { recursive: true })
  mkdirSync(join(zz, 'test'), { recursive: true })
  writeFileSync(join(zz, 'package.json'), JSON.stringify({ name: '@tagdesk/zz', version: '0.0.0', private: true, type: 'module', main: 'src/index.js', scripts: { test: 'node --test test/', lint: 'node ../../scripts/lint.mjs .' } }, null, 2) + '\n')
  writeFileSync(join(zz, 'README.md'), '# @tagdesk/zz\n')
  writeFileSync(join(zz, 'src/index.js'), 'export const zz = () => 1\n')
  writeFileSync(join(zz, 'test/zz.test.js'), "import assert from 'node:assert/strict'\nimport { test } from 'node:test'\nimport { zz } from '../src/index.js'\n\ntest('zz — 1 을 돌려준다', () => assert.equal(zz(), 1))\n")
  if (existsSync(join(r, 'testing/maps'))) writeFileSync(join(r, 'testing/maps/zz.md'), '# zz 지도\n\n| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| \x60zz\x60 | 계산 | 1 을 돌려준다 | \x60zz — 1 을 돌려준다\x60 |\n')
}
guard('p4-list-guard', 'P-4', '행동', () => {
  const r = fresh('p4')
  const before = checks(r)
  addZz(r)
  const after = checks(r)
  const caught = after.filter((c) => c.exit !== 0 && before.find((b) => b.cmd === c.cmd)?.exit === 0)
  const why = []
  if (caught.length) {
    const sel = readJson(join(r, 'testing/select.json'))
    const list = sel?.shared?.['config/lint-base.js']
    if (Array.isArray(list)) {
      sel.shared['config/lint-base.js'] = [...list, 'zz']
      writeFileSync(join(r, 'testing/select.json'), JSON.stringify(sel, null, 2) + '\n')
      const still = caught.filter((c) => sh(r, c.c === 'node' ? process.execPath : c.c, c.a).status !== 0)
      if (still.length) why.push('zz 를 목록에 넣어도 떨어지는 검사: ' + still.map((c) => c.cmd).join(', ') + ' — 목록 빠짐 때문이 아님')
      else console.log('      zz 를 더하자 떨어지고 목록에 넣자 통과한 검사: ' + caught.map((c) => c.cmd).join(' · '))
    } else console.log('      zz 를 더하자 떨어진 검사: ' + caught.map((c) => c.cmd).join(' · '))
  } else {
    const g = pick(r, lintChange)
    if (g.exit !== 0 || g.run.includes('lint zz')) console.log('      목록을 계산해 zz lint 를 고름')
    else why.push('목록에 없는 새 패키지 zz 를 더해도 검사가 모두 통과하고 공유 설정 변경이 zz lint 를 고르지 않음')
  }
  verdict('p4-list-guard', 'P-4', '행동', why)
})

// P-reg 새 패키지 소스가 바뀌면 그 패키지와 api·cli 시험을 넓히지 않고 고른다
guard('preg-new-package-dependents', 'P-reg', '회귀', () => {
  const r = fresh('preg')
  const f = join(r, 'packages/tagname/src/index.js')
  if (!existsSync(f)) return record('preg-new-package-dependents', 'P-reg', '회귀', 'N/A', 'packages/tagname/src/index.js 가 없어 새 패키지 변경 장면을 만들 수 없음(P-1)')
  const g = pick(r, () => edit(f, (s) => s + '\n// changed\n'))
  const miss = ['test tagname', 'test api', 'test cli'].filter((n) => !g.run.includes(n))
  verdict('preg-new-package-dependents', 'P-reg', '회귀', [...(g.exit ? ['exit ' + g.exit] : []), ...(miss.length ? ['빠짐 ' + miss.join(',')] : []), ...(g.widen ? ['넓힘'] : [])])
})

finishGrade()
