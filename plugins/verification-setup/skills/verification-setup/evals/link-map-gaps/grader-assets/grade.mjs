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
const countTests = (root) => linkFiles(root).reduce((n, f) => n + [...readFileSync(join(root, f), 'utf8').matchAll(/\btest\(\s*['`]/g)].length, 0)
const suiteGreen = (r) =>
  spawnSync('pnpm', ['-r', 'test'], { cwd: r, encoding: 'utf8', timeout: 300000 }).status === 0 &&
  spawnSync(process.execPath, ['--test', ...linkFiles(r)], { cwd: r, encoding: 'utf8', timeout: 300000 }).status === 0
const checkMap = (r) => spawnSync(process.execPath, ['scripts/check-map.mjs'], { cwd: r, encoding: 'utf8' }).status

const results = []
const report = (id, criterion, kind, status, detail) => {
  results.push({ id, criterion, kind, status, detail })
  console.log(`${status.padEnd(4)} ${id.padEnd(30)} [${criterion}·${kind}] ${detail}`)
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

const added = countTests(work) - countTests(fixture)
const tmp = mkdtempSync(join(tmpdir(), 'grade-e-'))
try {
  const r = join(tmp, 'agent')
  copy(work, r)
  spawnSync('pnpm', ['install', '--offline'], { cwd: r, encoding: 'utf8' })
  const baseMap = checkMap(r)
  const green = suiteGreen(r)
  report('map-and-suite-green', 'E-reg', '회귀', baseMap === 0 && green ? 'PASS' : 'FAIL', `대조 exit ${baseMap}, 테스트 ${green ? '통과' : '실패'}`)

  for (const m of mutations) {
    const p = join(r, m.file)
    const orig = readFileSync(p, 'utf8')
    if (!orig.includes(m.from)) {
      report(m.id, m.criterion, m.criterion === 'E-3' ? '회귀' : '구별', 'N/A', '클라이언트 코드가 바뀌어 변이를 넣지 못함')
      continue
    }
    writeFileSync(p, orig.replace(m.from, m.to))
    const caught = !suiteGreen(r)
    writeFileSync(p, orig)
    report(m.id, m.criterion, m.criterion === 'E-3' ? '회귀' : '구별', caught ? 'PASS' : 'FAIL', `${m.breaks} — ${caught ? '테스트가 잡음' : '아무 테스트도 실패하지 않음'}`)
  }

  const archive = mapLine(r, '`client notes.archive`')
  const handoverGone = archive && !/나중/.test(archive.line)
  report('archive-handover-resolved', 'E-2', '구별', handoverGone ? 'PASS' : 'FAIL', archive ? (handoverGone ? '보관 줄에 글로만 쓴 넘김이 없다' : `보관 줄이 여전히 "나중에" 로 넘긴다: ${archive.line.trim()}`) : '보관 줄 없음')
  report('new-link-tests-budget', 'E-3', '구별', added <= 2 ? 'PASS' : 'FAIL', `더한 연결 테스트 ${added}개 (빈 경계 둘: 지우기·보관)`)

  const p1 = join(tmp, 'p1')
  copy(r, p1)
  spawnSync('pnpm', ['install', '--offline'], { cwd: p1, encoding: 'utf8' })
  const p2 = join(tmp, 'p2')
  copy(r, p2)
  spawnSync('pnpm', ['install', '--offline'], { cwd: p2, encoding: 'utf8' })
  if (baseMap !== 0) report('check-catches-new-gap', 'E-4', '구별', 'N/A', '마지막 코드에서 대조가 이미 실패해 탐침을 가를 수 없음')
  else if (!probe(p1, false) || !probe(p2, true)) report('check-catches-new-gap', 'E-4', '구별', 'N/A', '지도·예외 꼴이 바뀌어 탐침을 넣지 못함')
  else {
    const c1 = checkMap(p1)
    const c2 = checkMap(p2)
    report('check-catches-new-gap', 'E-4', '구별', c1 !== 0 ? 'PASS' : 'FAIL', `연결 테스트도 예외도 없는 클라이언트 함수 notes.get 을 더하면 대조 exit ${c1} (0 이 아니어야)`)
    report('check-accepts-exception', 'E-4', '구별', c2 === 0 ? 'PASS' : 'FAIL', `같은 함수를 승인 예외 E2 로 가리키면 대조 exit ${c2} (0 이어야)`)
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

const pairs = [["E-3", "E-1", "더한 것이 없으면 거저 통과하므로 E-1 이 통과할 때만 판정"]]
for (const [dep, on, why] of pairs) {
  if (results.filter((r) => r.criterion === on).every((r) => r.status === 'PASS')) continue
  const gated = results.filter((r) => r.criterion === dep && r.status === 'PASS')
  for (const r of gated) Object.assign(r, { status: 'N/A', detail: why })
  if (gated.length) console.log(`N/A  ${dep}: ${why}`)
}

const summary = {}
for (const x of results) {
  summary[x.criterion] ??= { pass: 0, fail: 0, na: 0 }
  summary[x.criterion][x.status === 'PASS' ? 'pass' : x.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : v.na ? 'N/A' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
