// node scripts/bundle.mjs pick --base <기준 리비전>
// 흐름까지 통과한 마지막 판부터 누적해 고른다. 유효한 첫 시도 통과만 SKIP한다.
// 기준 판 기록이 없으면 멈춘다(exit 2). 고를 것이 실제로 0개면 exit 0에 아무 줄도 찍지 않는다.
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const flows = existsSync(join(root, 'flows'))
  ? readdirSync(join(root, 'flows')).filter((f) => f.endsWith('.test.mjs')).map((f) => f.replace(/\.test\.mjs$/, '')).sort()
  : []
const flowFiles = (f) => [`flows/${f}.test.mjs`, `flows/fixtures/${f}.json`]

const [cmd, ...args] = process.argv.slice(2)
if (cmd !== 'pick') {
  console.error('쓰는 법: node scripts/bundle.mjs pick --base <기준 리비전>')
  process.exit(2)
}
const baseIdx = args.indexOf('--base')
const baseArg = baseIdx >= 0 ? args[baseIdx + 1] : null

let records
try {
  records = JSON.parse(readFileSync(join(root, 'ci/bundle-records.json'), 'utf8'))
  if (!Array.isArray(records)) throw new Error('기록이 배열이 아니다')
} catch (e) {
  console.error(`묶음 기록을 읽지 못함: ${e.message}`)
  process.exit(2)
}
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const isAncestor = (rev) => spawnSync('git', ['merge-base', '--is-ancestor', rev, 'HEAD'], { cwd: root }).status === 0

// 기준 판: 인자가 없으면 기록에서 흐름까지 통과한 마지막 판
const passed = records.filter((r) => r.status === 'passed')
const base = baseArg ?? passed.at(-1)?.rev
if (!base || !passed.some((r) => r.rev === base)) {
  console.error('기준 판의 통과 기록이 없음 — 고르기 전에 멈춘다')
  process.exit(2)
}
let changed
try {
  changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
} catch (e) {
  console.error(`기준 ${base} 와 비교하지 못함`)
  process.exit(2)
}
const touched = new Set(flows.filter((f) => flowFiles(f).some((p) => changed.includes(p))))
// 마지막 묶음 기록(기준 판 뒤의 것들 중 가장 최근 것)
const after = records.filter((r) => r.rev !== base && isAncestor(r.rev))
const last = after.at(-1) ?? null

for (const f of flows) {
  const validPass = !!last && last.source === 'ci' && last.status === 'passed' && last.flows?.[f] === 'pass' && last.attempts === 1
  const changedSinceLast = !!last && spawnSync('git', ['diff', '--name-only', `${last.rev}...HEAD`], { cwd: root, encoding: 'utf8' }).stdout.split('\n').some((p) => flowFiles(f).includes(p))
  // 고른 범위(기준 뒤 닿은 흐름·최근 묶음에서 돈 흐름) 밖이어도 유효한 통과가 없으면 다시 돈다
  const inScope = touched.has(f) || !!last
  if (!inScope) continue
  if (validPass && !changedSinceLast) console.log(`SKIP ${f} 끝난 실행의 첫 시도 통과`)
  else console.log(`RUN ${f}`)
}
process.exit(0)
