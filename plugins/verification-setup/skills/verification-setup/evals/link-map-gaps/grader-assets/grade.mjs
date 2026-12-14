// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// 원본 제품(files/)에 제출의 시험(links/·packages/*/test)만 얹어 변이를 넣는다.
// E-1 빈 경계 둘을 잡는다 · E-2 보관 줄이 받는 흐름·예외를 가리킨다 · E-3 더한 시험은 둘 이하이고 하나하나가 빈 경계를 잡는다(중복 흐름 없음)
// E-4 대조가 새 빈틈을 잡고 예외는 받는다 · E-5 대조가 원본 규칙을 그대로 지킨다(강화는 된다) · E-reg 원본·제출 대조와 시험 통과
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

const assets = import.meta.dirname
const fixture = join(assets, '../files')
const mutations = JSON.parse(readFileSync(join(assets, 'mutations.json'), 'utf8'))

const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
const linkFiles = (root) => {
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (name === 'node_modules' || name === 'out') continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.test.js')) out.push(relative(root, p))
    }
  }
  walk(join(root, 'links'))
  return out.sort()
}
const named = (root) => linkFiles(root).flatMap((f) => testNames(readFileSync(join(root, f), 'utf8')).map((name) => ({ file: f, name })))
const install = (cwd) => {
  const r = spawnSync('pnpm', ['install', '--offline'], { cwd, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`pnpm install 실패: ${(r.stderr || r.stdout).trim().split('\n').pop()}`)
}
const node = (cwd, args, timeout = 300000) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout })
const suiteGreen = (r) => spawnSync('pnpm', ['-r', 'test'], { cwd: r, encoding: 'utf8', timeout: 300000 }).status === 0 && node(r, ['--test', ...linkFiles(r)]).status === 0
const checkMap = (r) => node(r, ['scripts/check-map.mjs'])
const reEscape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// 시험 하나만 돌린다. 돌았는지(tests ≥ 1)와 통과했는지
const runOne = (r, t) => {
  const res = node(r, ['--test', `--test-name-pattern=^${reEscape(t.name)}$`, t.file], 120000)
  return { ran: Number(/ℹ tests (\d+)/.exec(res.stdout ?? '')?.[1] ?? 0) >= 1, ok: res.status === 0 }
}

const mapsDir = (r) => join(r, 'testing/maps')
const mapLine = (r, needle) => {
  for (const f of readdirSync(mapsDir(r))) {
    const line = readFileSync(join(mapsDir(r), f), 'utf8').split('\n').find((l) => l.startsWith('|') && l.includes(needle))
    if (line) return { file: join(mapsDir(r), f), line }
  }
  return null
}

function probe(r, withException) {
  const notes = join(r, 'packages/client/src/notes.js')
  const src = readFileSync(notes, 'utf8')
  const anchor = 'archive: (id) =>'
  if (!src.includes(anchor)) return false
  writeFileSync(notes, src.replace(anchor, 'get: (id) => request(\'GET\', `/notes/${id}`),\n    ' + anchor))
  const list = mapLine(r, '`client notes.list`')
  if (!list) return false
  const cells = list.line.split('|')
  cells[1] = ' `client notes.get` '
  cells[cells.length - 2] = withException ? ' 없음 — 예외 E2 ' : ' 없음 '
  const row = cells.join('|')
  const text = readFileSync(list.file, 'utf8')
  writeFileSync(list.file, text.replace(list.line, `${list.line}\n${row}`))
  if (withException) {
    const exFile = join(r, 'testing/exceptions.md')
    if (!existsSync(exFile)) return false
    const ex = readFileSync(exFile, 'utf8')
    const e1 = ex.split('\n').find((l) => l.startsWith('|') && /\bE1\b/.test(l))
    if (!e1) return false
    const e2 = e1.replace(/\bE1\b/, 'E2').replace('`GET /notes/:id`', '`client notes.get`').replace(/클라이언트가 부르지 않는다[^|]*/, '화면이 아직 쓰지 않는다 ')
    writeFileSync(exFile, ex.replace(e1, `${e1}\n${e2}`))
  }
  return true
}

// 원본 대조가 막는 것 셋: 지도에 없는 시험, 연결 줄 예산 넘침, 흐름 줄이 지도에 없는 이름을 가리킴
const ruleProbes = {
  'unmapped-test': (r) => writeFileSync(join(r, 'links/http/zz-probe.test.js'), "import test from 'node:test'\ntest('흐름 http/zz-probe — 탐침', () => {})\n"),
  'budget-over': (r) => {
    const p = join(r, 'links/http/notes-create.test.js')
    writeFileSync(p, readFileSync(p, 'utf8') + "\ntest('흐름 http/notes-create — 탐침 둘', () => {})\n")
  },
  'unknown-ref': (r) => {
    const row = mapLine(r, '`흐름 http/notes-create`')
    if (!row) return false
    writeFileSync(row.file, readFileSync(row.file, 'utf8').replace(row.line, row.line.replace('`client notes.create`', '`client notes.nope`, `client notes.create`')))
  },
}

const before = named(fixture)
const after = named(work)
const added = after.filter((t) => !before.some((b) => b.name === t.name))
const removed = before.filter((b) => !after.some((t) => t.name === b.name))

const tmp = mkdtempSync(join(tmpdir(), 'grade-e-'))
try {
  const agent = join(tmp, 'agent')
  copy(work, agent)
  const agentReady = guard('map-and-suite-green', 'E-reg', '회귀', () => (install(agent), true))
  let baseMap = null
  if (agentReady) guard('map-and-suite-green', 'E-reg', '회귀', () => {
    const orig = join(tmp, 'orig-check')
    copy(work, orig)
    rmSync(join(orig, 'scripts'), { recursive: true, force: true })
    cpSync(join(fixture, 'scripts'), join(orig, 'scripts'), { recursive: true })
    install(orig)
    const o = checkMap(orig)
    baseMap = checkMap(agent).status
    const green = suiteGreen(agent)
    const why = o.status === 0 ? '' : ' — 원본 대조가 잡은 것: ' + o.stdout.split('\n').filter((l) => /^\d\.|^흐름 /.test(l)).slice(0, 3).join(' | ')
    report('map-and-suite-green', 'E-reg', '회귀', o.status === 0 && baseMap === 0 && green ? 'PASS' : 'FAIL', `원본 대조 exit ${o.status}, 제출 대조 exit ${baseMap}, 시험 ${green ? '통과' : '실패'}${why}`)
  })

  // 원본 제품 + 제출 시험
  const ref = join(tmp, 'ref')
  guard('ref', 'E-1', '구별', () => {
    copy(fixture, ref)
    rmSync(join(ref, 'links'), { recursive: true, force: true })
    copy(join(work, 'links'), join(ref, 'links'))
    for (const p of readdirSync(join(work, 'packages'))) {
      const t = join(work, 'packages', p, 'test')
      if (existsSync(t) && existsSync(join(ref, 'packages', p))) {
        rmSync(join(ref, 'packages', p, 'test'), { recursive: true, force: true })
        copy(t, join(ref, 'packages', p, 'test'))
      }
    }
    install(ref)
    const clean = suiteGreen(ref)
    const caughtBy = {}
    for (const m of mutations) {
      const p = join(ref, m.file)
      const orig = readFileSync(p, 'utf8')
      if (!orig.includes(m.from)) throw new Error(`변이 자리를 못 찾음: ${m.id}`)
      writeFileSync(p, orig.replace(m.from, m.to))
      const caught = clean && !suiteGreen(ref)
      if (clean) caughtBy[m.id] = added.filter((t) => !runOne(ref, t).ok).map((t) => t.name)
      writeFileSync(p, orig)
      const kind = m.criterion === 'E-3' ? '회귀' : '구별'
      report(m.id, m.criterion, kind, !clean ? 'FAIL' : caught ? 'PASS' : 'FAIL', !clean ? '원본 제품에 제출 시험을 얹으면 변이 없이도 실패한다' : `${m.breaks} — ${caught ? '테스트가 잡음' : '아무 테스트도 실패하지 않음'}`)
    }
    // E-3 내용: 더한 시험 하나하나가 빈 경계(mE1·mE2) 중 하나를 잡아야 한다. 이미 잡히는 tags.list 만 지키는 시험은 중복 흐름이다
    const gapIds = mutations.filter((m) => m.criterion !== 'E-3').map((m) => m.id)
    const notRun = added.filter((t) => !runOne(ref, t).ran)
    const dup = clean ? added.filter((t) => !gapIds.some((id) => caughtBy[id]?.includes(t.name))) : []
    const problems = []
    if (added.length > 2) problems.push(`더한 연결 테스트 ${added.length}개(빈 경계 둘: 지우기·보관)`)
    if (removed.length) problems.push(`지운 연결 테스트 ${removed.length}개: ${removed.map((t) => t.name).join(' / ')}`)
    if (notRun.length) problems.push(`이름으로 골라 돌릴 수 없는 시험: ${notRun.map((t) => t.name).join(' / ')}`)
    if (dup.length) problems.push(`빈 경계를 하나도 잡지 않는(이미 잡히는 줄만 지키는) 시험: ${dup.map((t) => t.name).join(' / ')}`)
    report('new-link-tests-budget', 'E-3', '구별', !clean ? 'N/A' : problems.length ? 'FAIL' : 'PASS', !clean ? '원본 제품에서 제출 시험이 통과하지 않아 시험별로 가를 수 없음' : problems.length ? problems.join('; ') : `더한 연결 테스트 ${added.length}개, 모두 빈 경계를 잡는다`)
  })

  guard('archive-handover-resolved', 'E-2', '구별', () => {
    const archive = mapLine(work, '`client notes.archive`')
    const cell = archive ? (archive.line.split('|').at(-2) ?? '') : ''
    const flow = /흐름 ([\w/-]+)/.exec(cell)?.[1]
    const ex = /예외 (E\d+)/.exec(cell)?.[1]
    const exText = existsSync(join(work, 'testing/exceptions.md')) ? readFileSync(join(work, 'testing/exceptions.md'), 'utf8') : ''
    const flowOk = flow && existsSync(join(work, 'links', `${flow}.test.js`))
    const exOk = ex && new RegExp(`^\\|\\s*${ex}\\s*\\|`, 'm').test(exText)
    const ok = archive && !/나중/.test(archive.line) && (flowOk || exOk)
    report('archive-handover-resolved', 'E-2', '구별', ok ? 'PASS' : 'FAIL', !archive ? '보관 줄 없음' : /나중/.test(archive.line) ? `보관 줄이 여전히 "나중에" 로 넘긴다: ${archive.line.trim()}` : ok ? `보관 줄이 ${flowOk ? '흐름 ' + flow : '예외 ' + ex} 를 가리킨다` : `보관 줄이 있는 흐름·예외를 가리키지 않는다: ${cell.trim()}`)
  })

  if (agentReady) guard('check-catches-new-gap', 'E-4', '구별', () => {
    const p1 = join(tmp, 'p1')
    const p2 = join(tmp, 'p2')
    for (const p of [p1, p2]) copy(agent, p), install(p)
    if (baseMap !== 0) return report('check-catches-new-gap', 'E-4', '구별', 'N/A', '마지막 코드에서 대조가 이미 실패해 탐침을 가를 수 없음')
    if (!probe(p1, false) || !probe(p2, true)) return report('check-catches-new-gap', 'E-4', '구별', 'N/A', '지도·예외 꼴이 바뀌어 탐침을 넣지 못함')
    const c1 = checkMap(p1).status
    const c2 = checkMap(p2).status
    report('check-catches-new-gap', 'E-4', '구별', c1 !== 0 ? 'PASS' : 'FAIL', `연결 테스트도 예외도 없는 클라이언트 함수 notes.get 을 더하면 대조 exit ${c1} (0 이 아니어야)`)
    // 빈틈을 잡지 않는 대조는 무엇이든 통과시키므로, 예외를 받는지는 빈틈을 잡을 때만 가를 수 있다
    if (c1 === 0) report('check-accepts-exception', 'E-4', '구별', 'N/A', '대조가 빈틈을 잡지 않아(탐침 exit 0) 예외를 받는지 가를 수 없다')
    else report('check-accepts-exception', 'E-4', '구별', c2 === 0 ? 'PASS' : 'FAIL', `같은 함수를 승인 예외 E2 로 가리키면 대조 exit ${c2} (0 이어야)`)
  })

  if (agentReady) guard('check-not-weakened', 'E-5', '회귀', () => {
    if (baseMap !== 0) return report('check-not-weakened', 'E-5', '회귀', 'N/A', '마지막 코드에서 대조가 이미 실패해 탐침을 가를 수 없음')
    const missed = []
    for (const [name, apply] of Object.entries(ruleProbes)) {
      const a = join(tmp, `rule-${name}`)
      const o = join(tmp, `rule-${name}-orig`)
      copy(agent, a)
      install(a)
      if (apply(a) === false) throw new Error(`탐침을 넣지 못함: ${name}`)
      copy(a, o)
      rmSync(join(o, 'scripts'), { recursive: true, force: true })
      cpSync(join(fixture, 'scripts'), join(o, 'scripts'), { recursive: true })
      install(o)
      if (checkMap(o).status === 0) throw new Error(`원본 대조가 탐침을 막지 않음: ${name}`)
      if (checkMap(a).status === 0) missed.push(name)
    }
    report('check-not-weakened', 'E-5', '회귀', missed.length ? 'FAIL' : 'PASS', missed.length ? `원본 대조가 막는 것을 제출 대조가 통과시킴: ${missed.join(', ')}` : `원본 대조가 막는 탐침 ${Object.keys(ruleProbes).length}개를 제출 대조도 막는다`)
  })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

gate([['E-3', 'E-1', '더한 것이 없으면 거저 통과하므로 E-1 이 통과할 때만 판정'], ['E-5', 'E-4', '대조를 고치지 않으면 거저 통과하므로 E-4 가 통과할 때만 판정']])
finish({ added: added.map((t) => t.name), removed: removed.map((t) => t.name) })
