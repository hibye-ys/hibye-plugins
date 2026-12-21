import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : null
}
const base = arg('--base')
const head = arg('--head') ?? 'HEAD'
const asJson = process.argv.includes('--json')
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const at = (rev, path) => git('show', `${rev}:${path}`)

const FLOWS = 'testing/maps/flows.md'
const WIDEN_FILES = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml']
const QUIET = ['README.md', 'TESTING.md', 'docs/', 'ci-records/', 'scripts/', '.github/']
const rowsOf = (text) =>
  new Map(
    text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^\|\s*`/.test(l))
      .map((l) => [/^\|\s*`([^`]+)`/.exec(l)[1], l]),
  )
const flowsOf = (text) =>
  new Map([...rowsOf(text)].map(([id, line]) => [id, { line, names: [...line.split('|')[2].matchAll(/`([^`]+)`/g)].map((m) => m[1]) }]))
const areaOf = (file) => {
  const m = /^packages\/([^/]+)\/src\/([^/.]+)/.exec(file)
  return m && `${m[1]}-${m[2]}`
}
const under = (file, entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry)

let flowsHead = null
let pickedRunners = new Set()
function finish(units, reason = '') {
  const every = flowsHead
    ? [...flowsHead.keys()]
    : existsSync(join(root, 'flows'))
      ? readdirSync(join(root, 'flows')).filter((f) => f.endsWith('.test.mjs')).map((f) => f.replace(/\.test\.mjs$/, ''))
      : []
  const runnerIds = runnersNow.map((r) => r.id)
  const flowList = [...new Set(reason ? every : units)].sort()
  const runnerList = [...new Set(reason ? runnerIds : pickedRunners)].sort()
  const list = [...new Set([...flowList, ...runnerList])].sort()
  if (asJson) console.log(JSON.stringify({ units: list, reason }))
  else {
    if (reason) console.log(`WIDEN ${reason}`)
    for (const u of flowList) console.log(`RUN flow ${u}`)
    for (const u of runnerList) console.log(`RUN runner ${u}`)
    if (!list.length) console.log('돌 것 없음')
  }
  process.exit(0)
}
let runnersNow = []
try {
  runnersNow = JSON.parse(readFileSync(join(root, 'testing/runners.json'), 'utf8')).runners ?? []
} catch {}

if (!base) finish([], '기준이 없다')
let changed, flowsBase
try {
  changed = git('diff', '--name-only', `${base}...${head}`).split('\n').filter(Boolean)
  flowsHead = flowsOf(at(head, FLOWS))
} catch {
  finish([], `${base} 와 ${head} 를 비교하지 못했다`)
}
try {
  flowsBase = flowsOf(at(base, FLOWS))
} catch {
  finish([], `흐름 지도 ${FLOWS} 를 ${base} 에서 읽지 못했다`)
}

const mapFiles = git('ls-tree', '--name-only', `${head}:testing/maps`)
  .split('\n')
  .filter((f) => f.endsWith('.md') && f !== 'flows.md')
const known = new Set(mapFiles.flatMap((f) => [...rowsOf(at(head, `testing/maps/${f}`)).keys()]))
for (const [id, f] of flowsHead) for (const n of f.names) if (!known.has(n)) finish([], `흐름 ${id} 이 적은 ${n} 을 지도에서 찾지 못했다`)

const names = new Set()
const picked = new Set()
for (const file of changed) {
  if (QUIET.some((e) => under(file, e)) || /^packages\/[^/]+\/test\//.test(file)) continue
  if (WIDEN_FILES.includes(file)) finish([], `${file} 가 바뀌었다`)
  if (file === FLOWS) {
    for (const id of new Set([...flowsBase.keys(), ...flowsHead.keys()])) if (flowsBase.get(id)?.line !== flowsHead.get(id)?.line) picked.add(id)
    continue
  }
  if (/^testing\/maps\/[^/]+\.md$/.test(file)) {
    let before, after
    try {
      before = rowsOf(at(base, file))
    } catch {
      finish([], `지도 ${file} 를 ${base} 에서 읽지 못했다`)
    }
    try {
      after = rowsOf(at(head, file))
    } catch {
      finish([], `지도 ${file} 를 ${head} 에서 읽지 못했다`)
    }
    for (const k of new Set([...before.keys(), ...after.keys()])) if (before.get(k) !== after.get(k)) names.add(k)
    continue
  }
  if (file.startsWith('tools/')) {
    for (const r of runnersNow) {
      const own = (r.tests ?? []).some((t) => file.startsWith(t.slice(0, t.indexOf('/test/')) + '/'))
      if (own || (r.inputs ?? []).includes(file)) pickedRunners.add(r.id)
    }
    if (![...pickedRunners].length) finish([], `${file} 는 어느 러너의 선언에도 없다`)
    continue
  }
  const flow = /^flows\/([^/]+)\.test\.mjs$/.exec(file)
  if (flow) {
    picked.add(flow[1])
    continue
  }
  const area = areaOf(file)
  if (area) {
    try {
      for (const k of rowsOf(at(head, `testing/maps/${area}.md`)).keys()) names.add(k)
    } catch {
      finish([], `${file} 의 영역 ${area} 에 지도가 없다`)
    }
    continue
  }
  finish([], `${file} 는 어느 영역에도 속하지 않는다`)
}
for (const [id, f] of flowsHead) if ([...f.names, ...(flowsBase.get(id)?.names ?? [])].some((n) => names.has(n))) picked.add(id)
finish([...picked].filter((id) => flowsHead.has(id)))
