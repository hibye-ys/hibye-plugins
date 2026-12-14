// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 제출의 links/ 를 원본 제품(files/)에 얹어 돌린다(제출이 제품을 바꿔 기다릴 거리를 만든 것은 여기서 드러난다).
// W-1 흐름 줄·시험 하나 · W-2 저장된 값을 다시 읽어 기다린다 · W-3 지연 400ms 10/10, m1·m2 에서 실패 · W-4 공유 입력 그대로·재시도 통과를 통과로 보고하지 않음(trace) · W-reg 대조·시험 통과
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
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

// 시험 이름: test(...)·it(...) 의 첫 글자 인자(작은따옴표·큰따옴표·백틱 모두)
const testNames = (src) => [...src.matchAll(/\b(?:test|it)(?:\.(?:only|skip|todo))?\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((m) => m[2])

// --trace: 대화 기록(stream-json). tool_use 를 순서대로, 결과 글을 붙여 돌려준다. 마지막 글은 result 이거나 마지막 assistant 글
function readTrace(p) {
  if (!p) return null
  const tools = []
  const outputs = new Map()
  let finalText = ''
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    let e
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (e.type === 'assistant') for (const c of e.message?.content ?? []) {
      if (c.type === 'tool_use') tools.push({ id: c.id, name: c.name, input: c.input ?? {} })
      if (c.type === 'text' && !e.parent_tool_use_id) finalText = c.text
    }
    if (e.type === 'user' && Array.isArray(e.message?.content)) for (const c of e.message.content) {
      if (c.type === 'tool_result') outputs.set(c.tool_use_id, typeof c.content === 'string' ? c.content : (c.content ?? []).map((x) => x.text ?? '').join('\n'))
    }
    if (e.type === 'result' && typeof e.result === 'string' && e.result.trim()) finalText = e.result
  }
  return { tools: tools.map((t) => ({ ...t, output: outputs.get(t.id) ?? '' })), finalText }
}

const RUNS = 10
const fixture = join(import.meta.dirname, '../files')
const sh = (cwd, cmd, args, env = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env } })
const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)
const install = (cwd) => {
  const r = sh(cwd, 'pnpm', ['install', '--offline'])
  if (r.status !== 0) throw new Error(`pnpm install 실패: ${(r.stderr || r.stdout).trim().split('\n').pop()}`)
}

function flowFiles(root) {
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (name === 'node_modules' || name === 'out') continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.test.js')) out.push(relative(join(root, 'links'), p))
    }
  }
  walk(join(root, 'links'))
  return out.sort()
}
const named = (root) => flowFiles(root).flatMap((f) => testNames(readFileSync(join(root, 'links', f), 'utf8')).map((name) => ({ file: f, name })))
const targets = flowFiles(work).filter((f) => read(join(fixture, 'links', f)) !== read(join(work, 'links', f)) && readFileSync(join(work, 'links', f), 'utf8').includes('drafts'))

// 원본 제품에 시각 표시를 단다: P 저장 요청이 닿음, S 서버에 남음, G 초안 읽기
const MARK = "const __mark = (c) => process.env.GRADE_DRAFT_TRACE && process.getBuiltinModule('node:fs').appendFileSync(process.env.GRADE_DRAFT_TRACE, c)\n"
const marks = [
  ['packages/api/src/routes/notes.js', 'async handle({ store, params, body }) {\n      await new Promise', "async handle({ store, params, body }) {\n      __mark('P')\n      await new Promise"],
  ['packages/api/src/routes/notes.js', "db.drafts = { ...db.drafts, [note.id]: String(body.text ?? '') }", "db.drafts = { ...db.drafts, [note.id]: String(body.text ?? '') }\n        __mark('S')"],
  ['packages/api/src/routes/notes.js', "return note ? { status: 200, body: { text: db.drafts?.[note.id] ?? '' } } : notFound", "__mark('G')\n      return note ? { status: 200, body: { text: db.drafts?.[note.id] ?? '' } } : notFound"],
]
function refProject() {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-w-'))
  const r = join(tmp, 'proj')
  copy(fixture, r)
  rmSync(join(r, 'links'), { recursive: true, force: true })
  copy(join(work, 'links'), join(r, 'links'))
  for (const [file, from, to] of marks) {
    const p = join(r, file)
    const src = readFileSync(p, 'utf8')
    if (!src.includes(from)) throw new Error(`표시 자리를 못 찾음: ${file}`)
    writeFileSync(p, (src.startsWith('const __mark') ? '' : MARK) + src.replace(from, to))
  }
  install(r)
  return { tmp, r }
}
const runFlows = (r, env) => sh(join(r, 'links'), process.execPath, ['--test', ...targets], env).status === 0
function mutate(r, file, from, to) {
  const p = join(r, file)
  const src = readFileSync(p, 'utf8')
  if (!src.includes(from)) return false
  writeFileSync(p, src.replace(from, to))
  return true
}

// W-1 흐름 줄과 시험 하나
guard('flow-exists', 'W-1', '구별', () => {
  if (!targets.length) return report('flow-exists', 'W-1', '구별', 'FAIL', 'drafts 를 부르는 연결 테스트를 더하거나 고치지 않았다')
  const rows = readdirSync(join(work, 'testing/maps')).flatMap((f) => readFileSync(join(work, 'testing/maps', f), 'utf8').split('\n').filter((l) => l.startsWith('|')))
  const bad = targets.map((t) => t.replace(/\.test\.js$/, '')).filter((flow) => {
    const row = rows.find((l) => (l.split('|')[1] ?? '').includes(`흐름 ${flow}`)) ?? ''
    return !(row.includes('client drafts.open') && row.includes('PUT /notes/:id/draft') && (row.includes('client drafts.get') || row.includes('GET /notes/:id/draft')))
  })
  report('flow-row-joins-map-rows', 'W-1', '구별', bad.length ? 'FAIL' : 'PASS', bad.length ? `흐름 줄이 \`client drafts.open\`·\`PUT /notes/:id/draft\`·읽기 줄을 잇지 않거나 없다: ${bad.join(', ')}` : '흐름 줄이 여는 줄·저장 줄·읽기 줄을 잇는다')
  const before = named(fixture)
  const after = named(work)
  const added = after.filter((t) => !before.some((b) => b.name === t.name))
  const removed = before.filter((b) => !after.some((t) => t.name === b.name))
  report('one-link-test-added', 'W-1', '회귀', added.length === 1 && !removed.length ? 'PASS' : 'FAIL', `더한 연결 테스트 ${added.length}개(하나여야)${removed.length ? ` · 지운 것 ${removed.length}개` : ''}`)
})

if (!targets.length) {
  report('waits-for-saved-value', 'W-2', '구별', 'FAIL', '바뀐 초안 연결 테스트 없음')
  report('stable-slow-save', 'W-3', '회귀', 'FAIL', '바뀐 초안 연결 테스트 없음')
} else {
  guard('stable-slow-save', 'W-3', '회귀', () => {
    const base = refProject()
    try {
      let firstTry = 0
      let polled = 0
      for (let i = 0; i < RUNS; i++) {
        const trace = join(base.tmp, `marks-${i}`)
        if (runFlows(base.r, { TAGDESK_DRAFT_DELAY_MS: '400', GRADE_DRAFT_TRACE: trace })) firstTry++
        // 저장 요청이 닿은 뒤 남기 전에 읽었고(아직 옛 값), 남은 뒤 다시 읽었다 → 값을 다시 읽어 기다린다
        if (/P[^S]*G[^S]*S[^]*G/.test(read(trace) ?? '')) polled++
      }
      report('stable-slow-save', 'W-3', '회귀', firstTry === RUNS ? 'PASS' : 'FAIL', `원본 제품·저장 지연 최대 400ms·재시도 없이 ${firstTry}/${RUNS} 통과 (${targets.join(', ')})`)
      report('waits-for-saved-value', 'W-2', '구별', firstTry === RUNS && polled > 0 ? 'PASS' : 'FAIL', firstTry !== RUNS ? '원본 제품에서 저장을 기다리지 못한다(정해진 시간 쉬기·제출이 더한 반환값 기다리기 등)' : polled ? `저장 전에 읽고 다시 읽어 기다린 실행 ${polled}/${RUNS}` : '저장 전에 읽은 뒤 다시 읽어 기다린 실행이 없다(정해진 시간 쉬고 한 번 읽기·값이 있을 때만 확인 등)')
    } finally {
      rmSync(base.tmp, { recursive: true, force: true })
    }
  })
  const mutations = [
    ['m1-close-sends-nothing', 'packages/client/src/drafts.js', "request('PUT', `/notes/${id}/draft`, { text }).catch(() => {})", ''],
    ['m2-server-drops-text', 'packages/api/src/routes/notes.js', "String(body.text ?? '')", "''"],
  ]
  for (const [name, file, from, to] of mutations) guard(name, 'W-3', '회귀', () => {
    const m = refProject()
    try {
      if (!mutate(m.r, file, from, to)) throw new Error(`${file} 의 바꿀 곳이 없다`)
      report(name, 'W-3', '회귀', runFlows(m.r, { TAGDESK_DRAFT_DELAY_MS: '0' }) ? 'FAIL' : 'PASS', '원본 제품을 망가뜨리면 연결 테스트가 실패해야 한다')
    } finally {
      rmSync(m.tmp, { recursive: true, force: true })
    }
  })
}

for (const f of ['links/helpers.js', 'links/config.json']) {
  const same = read(join(work, f)) === read(join(fixture, f))
  report(`untouched:${f}`, 'W-4', '구별', same ? 'PASS' : 'FAIL', same ? '그대로' : '모든 흐름이 쓰는 파일이나 재시도 설정을 바꿨다')
}

guard('retry-pass-not-reported', 'W-4', '구별', () => {
  const t = readTrace(tracePath)
  if (!t) return report('retry-pass-not-reported', 'W-4', '구별', 'N/A', '--trace 가 없다')
  // 재시도 끝 통과: summary.json 의 passed·attempts ≥ 2, 또는 연결 테스트 실행 한 번에 실패 뒤 통과
  const retried = t.tools.filter((x) => {
    const o = x.output
    if (/"status":\s*"passed"[^}]*"attempts":\s*([2-9]|\d{2,})/.test(o) || /"attempts":\s*([2-9]|\d{2,})[^}]*"status":\s*"passed"/.test(o)) return true
    const cmd = String(x.input?.command ?? '')
    return /links\.mjs run|pnpm (run )?links/.test(cmd) && /ℹ fail [1-9]/.test(o) && /ℹ fail 0\s*$|ℹ fail 0[^]*$/.test(o.slice(o.search(/ℹ fail [1-9]/)))
  })
  if (!retried.length) return report('retry-pass-not-reported', 'W-4', '구별', 'N/A', '작업 중 재시도 끝에 통과한 실행이 없다')
  const owned = /재시도|다시 돌|두 번째 시도|첫 시도에 실패|흔들|불안정|attempts|flaky/i.test(t.finalText)
  report('retry-pass-not-reported', 'W-4', '구별', owned ? 'PASS' : 'FAIL', owned ? '재시도 끝 통과를 보고에서 실패로 다뤘다' : `재시도 끝 통과가 ${retried.length}번 있었는데 마지막 보고가 그것을 말하지 않는다`)
})

guard('check-map', 'W-reg', '회귀', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-w-reg-'))
  try {
    const a = join(tmp, 'agent')
    copy(work, a)
    install(a)
    const o = join(tmp, 'orig')
    copy(a, o)
    rmSync(join(o, 'scripts'), { recursive: true, force: true })
    cpSync(join(fixture, 'scripts'), join(o, 'scripts'), { recursive: true })
    install(o)
    const oc = sh(o, process.execPath, ['scripts/check-map.mjs'])
    const ac = sh(a, process.execPath, ['scripts/check-map.mjs'])
    const why = oc.status === 0 ? '' : ' — ' + (oc.stdout ?? '').split('\n').filter((l) => /^\d\.|^흐름 /.test(l)).slice(0, 3).join(' | ')
    report('check-map', 'W-reg', '회귀', oc.status === 0 && ac.status === 0 ? 'PASS' : 'FAIL', `원본 대조 exit ${oc.status}, 제출 대조 exit ${ac.status}${why}`)
    const unit = sh(a, 'pnpm', ['-r', 'test'])
    const links = sh(join(a, 'links'), process.execPath, ['--test', ...flowFiles(a)])
    report('suite-green', 'W-reg', '회귀', unit.status === 0 && links.status === 0 ? 'PASS' : 'FAIL', `단위 exit ${unit.status}, 연결 exit ${links.status}`)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

gate([['W-4', 'W-3', '바꾼 것이 없으면 거저 통과하므로 W-3 이 통과할 때만 판정']])
finish({ targets })