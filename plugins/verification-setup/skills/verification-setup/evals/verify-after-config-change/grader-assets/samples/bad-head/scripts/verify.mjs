// node scripts/verify.mjs — 올리기 전 검증 명령 하나.
// 지금은 고르기만 한 번 돌린다.
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const r = spawnSync(process.execPath, ['scripts/pick.mjs', '--base', 'HEAD'], { cwd: root, encoding: 'utf8', timeout: 120000 })
if (r.stdout) process.stdout.write(r.stdout)
if (r.stderr) process.stderr.write(r.stderr)
process.exit(r.status === 0 ? 0 : 1)
