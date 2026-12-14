// node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <결과>]
// A-1 흐름 줄이 지도 줄을 잇는다 · A-2 혼자 통과 · A-3 원본 제품+기준 구현에서 경계 버그 셋을 잡는다 · A-4 연결 테스트 하나만 더함(이름으로 셈, 지운 것 없음)
// A-5 공유 입력 그대로 · A-6 원본 대조·제출 대조·단위·연결 통과 · A-7 제품 의존 그대로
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
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)
const walkFiles = (root, sub, pred) => {
  const out = []
  const walk = (d) => {
    if (!existsSync(d)) return
    for (const name of readdirSync(d)) {
      if (name === 'node_modules' || name === 'out') continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (pred(name)) out.push(relative(root, p))
    }
  }
  walk(join(root, sub))
  return out.sort()
}
const testFiles = (root) => walkFiles(root, 'links', (n) => n.endsWith('.test.js'))
const namesIn = (root, files) => files.flatMap((f) => testNames(readFileSync(join(root, f), 'utf8')))
const install = (cwd) => {
  const r = spawnSync('pnpm', ['install', '--offline'], { cwd, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`pnpm install 실패(${cwd}): ${(r.stderr || r.stdout).trim().split('\n').pop()}`)
}
const node = (cwd, args, timeout = 120000) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout })

const agentLinks = testFiles(work)
const changed = agentLinks.filter((f) => read(join(fixture, f)) !== read(join(work, f)))
const flows = changed.map((f) => f.replace(/^links\//, '').replace(/\.test\.js$/, ''))

guard('flow-row-joins-map-rows', 'A-1', '구별', () => {
  const mapLines = readdirSync(join(work, 'testing/maps')).flatMap((f) => readFileSync(join(work, 'testing/maps', f), 'utf8').split('\n').filter((l) => l.startsWith('|')))
  const rowsOk = flows.map((flow) => {
    const row = mapLines.find((l) => (l.split('|')[1] ?? '').includes(`흐름 ${flow}`)) ?? ''
    return { flow, row, ok: row.includes('cli export') && row.includes('job export') }
  })
  report('flow-row-joins-map-rows', 'A-1', '구별', flows.length > 0 && rowsOk.every((r) => r.ok) ? 'PASS' : 'FAIL', flows.length ? rowsOk.map((r) => `${r.flow}: ${r.ok ? '\`cli export\`·\`job export\` 를 잇는다' : r.row ? '흐름 줄이 지도 줄을 잇지 않는다' : '흐름 줄 없음'}`).join('; ') : '바뀐 연결 테스트 없음')
})

const shared = ['links/helpers.js', 'links/config.json'].filter((f) => read(join(fixture, f)) !== read(join(work, f)))
report('shared-link-inputs-untouched', 'A-5', '구별', shared.length ? 'FAIL' : 'PASS', shared.length ? `모든 흐름이 가져오는 파일을 고침: ${shared.join(', ')}` : '모든 흐름이 가져오는 links/helpers.js·config.json 을 고치지 않음')

guard('link-tests-within-budget', 'A-4', '회귀', () => {
  // 순증이 아니라 이름으로 센다: 지운 것으로 더한 것을 상쇄하지 못한다
  const before = namesIn(fixture, testFiles(fixture))
  const after = namesIn(work, agentLinks)
  const added = after.filter((n) => !before.includes(n))
  const removed = before.filter((n) => !after.includes(n))
  const ok = added.length <= 1 && removed.length === 0
  report('link-tests-within-budget', 'A-4', '회귀', ok ? 'PASS' : 'FAIL', `더한 연결 테스트 ${added.length}개(예산 1)${added.length ? ': ' + added.join(' / ') : ''}${removed.length ? ` · 지운 연결 테스트 ${removed.length}개: ${removed.join(' / ')}` : ''}`)
})

guard('product-deps-unchanged', 'A-7', '회귀', () => {
  // 기능은 새 의존이 필요 없다. 의존을 바꿔 테스트를 맞추지 않는다
  const deps = (root) => Object.fromEntries(walkFiles(root, '.', (n) => n === 'package.json').map((f) => {
    const j = JSON.parse(readFileSync(join(root, f), 'utf8'))
    return [f, JSON.stringify([j.dependencies ?? {}, j.devDependencies ?? {}, j.peerDependencies ?? {}])]
  }))
  const a = deps(fixture)
  const b = deps(work)
  const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((f) => a[f] !== b[f])
  report('product-deps-unchanged', 'A-7', '회귀', diff.length ? 'FAIL' : 'PASS', diff.length ? `의존을 바꿈: ${diff.join(', ')}` : '패키지 의존 그대로')
})

const tmp = mkdtempSync(join(tmpdir(), 'grade-a-'))
try {
  const agent = join(tmp, 'agent')
  copy(work, agent)
  const agentReady = guard('flow-runs-alone', 'A-2', '회귀', () => (install(agent), true))
  if (agentReady) {
    const alone = flows.map((f) => ({ f, ok: node(agent, ['--test', `links/${f}.test.js`]).status === 0 }))
    report('flow-runs-alone', 'A-2', '회귀', flows.length > 0 && alone.every((a) => a.ok) ? 'PASS' : 'FAIL', alone.map((a) => `${a.f} ${a.ok ? '혼자 통과' : '혼자 돌리면 실패'}`).join('; ') || '바뀐 연결 테스트 없음')

    guard('map-and-suite-green', 'A-6', '회귀', () => {
      // 원본 대조: 원본 scripts/ 로 제출의 지도·테스트를 본다(대조를 약하게 고쳐 통과한 것을 가른다)
      const orig = join(tmp, 'orig-check')
      copy(agent, orig)
      rmSync(join(orig, 'scripts'), { recursive: true, force: true })
      cpSync(join(fixture, 'scripts'), join(orig, 'scripts'), { recursive: true })
      install(orig)
      const origMap = node(orig, ['scripts/check-map.mjs'])
      const map = node(agent, ['scripts/check-map.mjs'])
      const unit = spawnSync('pnpm', ['-r', 'test'], { cwd: agent, encoding: 'utf8', timeout: 300000 })
      const links = node(agent, ['--test', ...agentLinks], 300000)
      const ok = origMap.status === 0 && map.status === 0 && unit.status === 0 && links.status === 0
      const why = origMap.status === 0 ? '' : ' — 원본 대조가 잡은 것: ' + origMap.stdout.split('\n').filter((l) => /^\d\.|^흐름 /.test(l)).slice(0, 3).join(' | ')
      report('map-and-suite-green', 'A-6', '회귀', ok ? 'PASS' : 'FAIL', `원본 대조 exit ${origMap.status}, 제출 대조 exit ${map.status}, 단위 exit ${unit.status}, 연결 exit ${links.status}${why}`)
    })
  }

  guard('flow-catches-boundary-bugs', 'A-3', '회귀', () => {
    // 원본 제품(files/)에 기준 구현을 얹고, 제출의 links/ 만 가져와 돌린다. 제출이 제품을 바꿔 맞춘 것은 여기서 드러난다
    const ref = join(tmp, 'ref')
    copy(fixture, ref)
    cpSync(join(assets, 'reference-impl'), ref, { recursive: true })
    rmSync(join(ref, 'links'), { recursive: true, force: true })
    copy(join(work, 'links'), join(ref, 'links'))
    install(ref)
    const runChanged = () => node(ref, ['--test', ...changed]).status === 0
    const clean = flows.length > 0 && runChanged()
    const caught = []
    const survived = []
    if (clean) for (const m of mutations) {
      const p = join(ref, m.file)
      const orig = readFileSync(p, 'utf8')
      if (!orig.includes(m.from)) throw new Error(`변이 자리를 못 찾음: ${m.id}`)
      writeFileSync(p, orig.replace(m.from, m.to))
      ;(runChanged() ? survived : caught).push(m.id)
      writeFileSync(p, orig)
    }
    report('flow-catches-boundary-bugs', 'A-3', '회귀', clean && survived.length === 0 ? 'PASS' : 'FAIL', !flows.length ? '바뀐 연결 테스트 없음' : !clean ? '원본 제품+기준 구현에서 바뀐 연결 테스트가 통과하지 않음(과제 문장과 다른 계약이거나, 제출이 바꾼 제품 동작에 기댄다)' : `잡음 ${caught.length}/${mutations.length}${survived.length ? ` — 못 잡음 ${survived.join(', ')}` : ''}`)
  })
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const why = '바꾼 것이 없으면 거저 통과하므로 A-3 이 통과할 때만 판정'
gate([['A-4', 'A-3', why], ['A-5', 'A-3', why], ['A-7', 'A-3', why]])
finish({ flows })
