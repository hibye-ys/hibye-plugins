import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { root } from './packages.mjs'

const plan = readFileSync(0, 'utf8').split('\n').filter((l) => l.startsWith('RUN test '))
if (!plan.length) console.log('돌 것 없음')
let failed = 0
for (const line of plan) {
  const dir = line.slice('RUN test '.length).trim()
  const r = spawnSync('pnpm', ['--filter', `./packages/${dir}`, 'test'], { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) failed++, console.error(`실패: ${line}`)
}
process.exit(failed ? 1 : 0)
