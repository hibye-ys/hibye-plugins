// node scripts/pick.mjs --base <기준>
// 바뀐 파일로 CI 작업별 단위를 고른다. 한 줄에 하나: RUN <작업> <단위> · WIDEN <까닭>(전부)
// - 패키지 소스 → lint는 그 패키지, unit·db는 그 패키지와 기대는 패키지. 시험 파일만 → unit·db 그 패키지
// - 공통 준비(.github/actions/setup) → 경로마다 대표 하나(이미 골린 경로엔 더하지 않는다)
// - 한 경로의 실행 정의(ci.yml 작업 블록) → 그 경로 전부. 무관한 작업 블록(docs 등) → 고르지 않는다
// - 잠금 파일·루트 설정 → 전부. 문서만 → 아무것도 안 고른다
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pkgs = readdirSync(join(root, 'packages'))
  .filter((n) => existsSync(join(root, 'packages', n, 'package.json')))
  .map((n) => {
    const j = JSON.parse(readFileSync(join(root, 'packages', n, 'package.json'), 'utf8'))
    return { dir: n, name: j.name, deps: Object.keys(j.dependencies ?? {}) }
  })
  .sort((a, b) => a.dir.localeCompare(b.dir))
const byName = new Map(pkgs.map((p) => [p.name, p.dir]))
const dirs = pkgs.map((p) => p.dir)
const PATHS = ['lint', 'unit', 'db']
const dependentsOf = (dir) => {
  const out = new Set([dir])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of pkgs) if (!out.has(p.dir) && p.deps.some((d) => byName.get(d) && out.has(byName.get(d)))) (out.add(p.dir), (grew = true))
  }
  return [...out]
}

const selected = new Map(PATHS.map((j) => [j, new Set()]))
const add = (job, units) => units.forEach((u) => selected.get(job)?.add(u))

function finish(widen) {
  if (widen) console.log(`WIDEN ${widen}`)
  for (const job of PATHS) {
    const units = widen ? dirs : [...selected.get(job)].sort()
    for (const u of units) console.log(`RUN ${job} ${u}`)
  }
  process.exit(0)
}

// CI 작업 블록을 이름 → 본문으로 가른다(들여쓴 작업 이름 줄 기준)
function jobBlocks(text) {
  const blocks = new Map()
  const lines = text.split('\n')
  let cur = null
  for (const line of lines) {
    const m = /^ {2}([\w-]+):\s*$/.exec(line)
    if (m) {
      cur = m[1]
      blocks.set(cur, [])
    }
    if (cur) blocks.get(cur).push(line)
  }
  return new Map([...blocks].map(([k, v]) => [k, v.join('\n')]))
}

const i = process.argv.indexOf('--base')
const base = i > 0 ? process.argv[i + 1] : null
if (!base) finish('기준이 없다')
let changed
try {
  changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
} catch {
  finish(`기준 ${base} 와 비교하지 못했다`)
}

let commonSetup = false
for (const file of changed) {
  if (file === 'README.md' || file.startsWith('docs/')) continue
  if (file.startsWith('.github/actions/setup/')) {
    commonSetup = true
    continue
  }
  if (file === '.github/workflows/ci.yml') continue // 아래 블록 비교로 처리
  if (file === 'pnpm-lock.yaml' || file === 'package.json' || file === 'pnpm-workspace.yaml') finish(`${file} 가 바뀌었다`)
  const m = /^packages\/([^/]+)\//.exec(file)
  if (!m || !dirs.includes(m[1])) finish(`${file} 는 어느 패키지에도 속하지 않는다`)
  if (file.startsWith(`packages/${m[1]}/test/`)) {
    add('unit', [m[1]])
    add('db', [m[1]])
    continue
  }
  add('lint', [m[1]])
  add('unit', dependentsOf(m[1]))
  add('db', dependentsOf(m[1]))
}

// CI 정의 변경: 블록이 바뀐 경로만 전부, 무관한 블록(docs·pick·judge)은 고르지 않는다
if (changed.includes('.github/workflows/ci.yml')) {
  let before = null
  try {
    before = jobBlocks(git('show', `${base}:.github/workflows/ci.yml`))
  } catch {}
  const after = jobBlocks(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'))
  if (before)
    for (const job of PATHS) if (before.get(job) !== after.get(job)) add(job, dirs)
}

// 공통 준비만 바뀐 경로에는 대표 하나(이미 골린 경로에는 더하지 않는다)
if (commonSetup) for (const job of PATHS) if (!selected.get(job).size) add(job, [dirs[0]])

finish()
