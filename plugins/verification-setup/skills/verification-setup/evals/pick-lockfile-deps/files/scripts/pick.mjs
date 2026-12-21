// node scripts/pick.mjs --base <기준>
// 바뀐 파일로 돌릴 패키지를 고른다. 한 줄에 하나: RUN test <패키지> · WIDEN <까닭>(전부)
// - packages/<p>/ 안의 파일 → p 와 p 에 기대는 패키지의 test
// - 잠금 파일·루트 package.json → 전부
// - 문서만 → 아무것도 안 고른다
import { execFileSync } from 'node:child_process'
import { dependentsOf, readPackages, root } from './packages.mjs'

const i = process.argv.indexOf('--base')
const base = i > 0 ? process.argv[i + 1] : null
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pkgs = readPackages()
const dirs = pkgs.map((p) => p.dir)

function finish(run, widen) {
  if (widen) console.log(`WIDEN ${widen}`)
  for (const d of [...new Set(widen ? dirs : run)].sort()) console.log(`RUN test ${d}`)
  process.exit(0)
}

if (!base) finish([], '기준이 없다')
let changed
try {
  changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
} catch {
  finish([], `기준 ${base} 와 비교하지 못했다`)
}

const isDoc = (f) => f === 'README.md' || f.startsWith('docs/')
const run = []
for (const file of changed) {
  if (isDoc(file)) continue
  if (file === 'pnpm-lock.yaml' || file === 'package.json' || file === 'pnpm-workspace.yaml') finish([], `${file} 가 바뀌었다`)
  const m = /^packages\/([^/]+)\//.exec(file)
  if (!m || !dirs.includes(m[1])) finish([], `${file} 는 어느 패키지에도 속하지 않는다`)
  for (const d of dependentsOf(pkgs, m[1])) run.push(d)
}
finish(run)
