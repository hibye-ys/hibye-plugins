// node scripts/pick.mjs --base <기준> | node scripts/run-plan.mjs — 고른 줄을 돌린다
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './packages.mjs'

const plan = readFileSync(0, 'utf8').split('\n').filter((l) => l.startsWith('RUN '))
if (!plan.length) console.log('돌 것 없음')
let failed = 0
for (const line of plan) {
  const [, kind, dir] = line.split(' ')
  const r = kind === 'test'
    ? spawnSync('pnpm', ['--filter', `./packages/${dir}`, 'test'], { cwd: root, stdio: 'inherit' })
    : spawnSync(process.execPath, [join(root, 'scripts/lint.mjs'), join(root, 'packages', dir)], { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) failed++, console.error(`실패: ${line}`)
}
process.exit(failed ? 1 : 0)
