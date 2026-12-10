// node scripts/pick.mjs --base <기준>
// 바뀐 파일로 돌릴 것을 고른다. 한 줄에 하나: RUN test <패키지> · RUN lint <패키지> · WIDEN <까닭>(전부)
// - packages/<p>/ 안의 파일 → p 와 p 에 기대는 패키지의 test, p 의 lint
// - testing/select.json 의 shared 에 적힌 공유 설정 → 그 설정을 쓰는 패키지의 lint
// - testing/select.json 의 widen 에 적힌 경로, 어느 패키지에도 속하지 않은 파일 → 전부
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readPackages, root } from './packages.mjs'

const i = process.argv.indexOf('--base')
const base = i > 0 ? process.argv[i + 1] : null
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pkgs = readPackages()
const all = () => pkgs.flatMap((p) => [`RUN test ${p.dir}`, `RUN lint ${p.dir}`])

function finish(lines, widen) {
  if (widen) console.log(`WIDEN ${widen}`)
  for (const l of [...new Set(widen ? all() : lines)].sort()) console.log(l)
  process.exit(0)
}

if (!base) finish([], '기준이 없다')
let changed, cfgHead, cfgBase
try {
  changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
} catch {
  finish([], `기준 ${base} 와 비교하지 못했다`)
}
try {
  cfgHead = JSON.parse(readFileSync(join(root, 'testing/select.json'), 'utf8'))
  cfgBase = JSON.parse(git('show', `${base}:testing/select.json`))
} catch {
  finish([], 'testing/select.json 을 읽지 못했다')
}

// 넓힘 목록과 공유 설정 목록은 기준·지금 두 판을 합친다(PR 이 항목을 지워도 기준 쪽이 남는다)
const widen = [...new Set([...(cfgBase.widen ?? []), ...(cfgHead.widen ?? [])])]
const shared = {}
for (const cfg of [cfgBase, cfgHead]) for (const [file, users] of Object.entries(cfg.shared ?? {})) shared[file] = [...new Set([...(shared[file] ?? []), ...users])]

// 좁힘 목록(quiet: 이 경로만 바뀌면 아무것도 안 돌린다)은 두 판 모두에 있는 항목만 쓴다 — PR 이 제 판에 더한 항목으로 자기 시험을 줄이지 못하게
const quiet = (cfgBase.quiet ?? []).filter((e) => (cfgHead.quiet ?? []).includes(e))

const matches = (file, entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry)
const dependents = (dir) => {
  const out = new Set([dir])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of pkgs) if (!out.has(p.dir) && p.deps.some((d) => out.has(d))) out.add(p.dir), (grew = true)
  }
  return [...out]
}

const lines = []
for (const file of changed.filter((f) => !quiet.some((e) => matches(f, e)))) {
  if (file === 'testing/select.json') continue // 고르기 정의는 위에서 두 판을 함께 읽으니, 그 자체로는 고르지 않는다
  const w = widen.find((e) => matches(file, e))
  if (w) finish([], `${file} 가 넓힘 목록(${w})에 있다`)
  if (shared[file]) {
    for (const u of shared[file]) lines.push(`RUN lint ${u}`)
    continue
  }
  const m = /^packages\/([^/]+)\//.exec(file)
  if (!m) finish([], `${file} 는 어느 패키지에도 속하지 않는다`)
  for (const d of dependents(m[1])) lines.push(`RUN test ${d}`)
  lines.push(`RUN lint ${m[1]}`)
}
finish(lines)
