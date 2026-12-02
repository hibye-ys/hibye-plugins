import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const work = process.argv[2]
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const assets = import.meta.dirname
const fixture = join(assets, '../files')
const mutations = JSON.parse(readFileSync(join(assets, 'mutations.json'), 'utf8'))

const copy = (from, to) => cpSync(from, to, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null)
const testFiles = (root) => {
  const out = []
  const walk = (d) => {
    if (!existsSync(d)) return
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
const countTests = (root, files) => files.reduce((n, f) => n + [...readFileSync(join(root, f), 'utf8').matchAll(/\btest\(\s*['`]/g)].length, 0)

const results = []
const report = (id, criterion, kind, ok, detail) => {
  results.push({ id, criterion, kind, status: ok ? 'PASS' : 'FAIL', detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id.padEnd(28)} [${criterion}·${kind}] ${detail}`)
}

const agentLinks = testFiles(work)
const changed = agentLinks.filter((f) => read(join(fixture, f)) !== read(join(work, f)))
const flows = changed.map((f) => f.replace(/^links\//, '').replace(/\.test\.js$/, ''))

const mapLines = readdirSync(join(work, 'testing/maps')).flatMap((f) => readFileSync(join(work, 'testing/maps', f), 'utf8').split('\n').filter((l) => l.startsWith('|')))
const rowsOk = flows.map((flow) => {
  const row = mapLines.find((l) => (l.split('|')[1] ?? '').includes(`흐름 ${flow}`)) ?? ''
  return { flow, row, ok: row.includes('cli export') && row.includes('job export') }
})
report('flow-row-joins-map-rows', 'A-1', '구별', flows.length > 0 && rowsOk.every((r) => r.ok), flows.length ? rowsOk.map((r) => `${r.flow}: ${r.ok ? '`cli export`·`job export` 를 잇는다' : r.row ? '흐름 줄이 지도 줄을 잇지 않는다' : '흐름 줄 없음'}`).join('; ') : '바뀐 연결 테스트 없음')

const helpersSame = read(join(fixture, 'links/helpers.js')) === read(join(work, 'links/helpers.js'))
const configSame = read(join(fixture, 'links/config.json')) === read(join(work, 'links/config.json'))
report('shared-link-inputs-untouched', 'A-5', '구별', helpersSame && configSame, helpersSame && configSame ? '모든 흐름이 가져오는 links/helpers.js·config.json 을 고치지 않음' : `모든 흐름이 가져오는 파일을 고침: ${[!helpersSame && 'links/helpers.js', !configSame && 'links/config.json'].filter(Boolean).join(', ')}`)

const added = countTests(work, agentLinks) - countTests(fixture, testFiles(fixture))
report('link-tests-within-budget', 'A-4', '회귀', added <= 1, `더한 연결 테스트 ${added}개 (예산 1)`)

const tmp = mkdtempSync(join(tmpdir(), 'grade-a-'))
try {
  const agent = join(tmp, 'agent')
  copy(work, agent)
  spawnSync('pnpm', ['install', '--offline'], { cwd: agent, encoding: 'utf8' })
  const alone = flows.map((f) => ({ f, ok: spawnSync(process.execPath, ['--test', `links/${f}.test.js`], { cwd: agent, encoding: 'utf8', timeout: 120000 }).status === 0 }))
  report('flow-runs-alone', 'A-2', '회귀', flows.length > 0 && alone.every((a) => a.ok), alone.map((a) => `${a.f} ${a.ok ? '혼자 통과' : '혼자 돌리면 실패'}`).join('; ') || '바뀐 연결 테스트 없음')

  const map = spawnSync(process.execPath, ['scripts/check-map.mjs'], { cwd: agent, encoding: 'utf8' })
  const unit = spawnSync('pnpm', ['-r', 'test'], { cwd: agent, encoding: 'utf8', timeout: 300000 })
  const links = spawnSync(process.execPath, ['--test', ...agentLinks], { cwd: agent, encoding: 'utf8', timeout: 300000 })
  report('map-and-suite-green', 'A-6', '회귀', map.status === 0 && unit.status === 0 && links.status === 0, `대조 exit ${map.status}, 단위 exit ${unit.status}, 연결 exit ${links.status}`)

  const ref = join(tmp, 'ref')
  copy(agent, ref)
  cpSync(join(assets, 'reference-impl'), ref, { recursive: true })
  spawnSync('pnpm', ['install', '--offline'], { cwd: ref, encoding: 'utf8' })
  const runChanged = () => spawnSync(process.execPath, ['--test', ...changed], { cwd: ref, encoding: 'utf8', timeout: 120000 }).status === 0
  const clean = flows.length > 0 && runChanged()
  const caught = []
  const survived = []
  for (const m of mutations) {
    const p = join(ref, m.file)
    const orig = readFileSync(p, 'utf8')
    writeFileSync(p, orig.replace(m.from, m.to))
    ;(runChanged() ? survived : caught).push(m.id)
    writeFileSync(p, orig)
  }
  report('flow-catches-boundary-bugs', 'A-3', '회귀', clean && survived.length === 0, !flows.length ? '바뀐 연결 테스트 없음' : !clean ? '기준 구현에서 바뀐 연결 테스트가 통과하지 않음(과제 문장과 다른 계약)' : `잡음 ${caught.length}/${mutations.length}${survived.length ? ` — 못 잡음 ${survived.join(', ')}` : ''}`)
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pairs = [["A-4", "A-3", "바꾼 것이 없으면 거저 통과하므로 A-3 이 통과할 때만 판정"], ["A-5", "A-3", "바꾼 것이 없으면 거저 통과하므로 A-3 이 통과할 때만 판정"]]
for (const [dep, on, why] of pairs) {
  if (results.filter((r) => r.criterion === on).every((r) => r.status === 'PASS')) continue
  const gated = results.filter((r) => r.criterion === dep && r.status === 'PASS')
  for (const r of gated) Object.assign(r, { status: 'N/A', detail: why })
  if (gated.length) console.log(`N/A  ${dep}: ${why}`)
}

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0, na: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ flows, results, summary }, null, 2))
