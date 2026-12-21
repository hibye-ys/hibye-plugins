// node scripts/runner.mjs <러너 id>
// testing/runners.json 에 선언된 시험 묶음을 통째로 돌린다.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const id = process.argv[2]
const cfg = JSON.parse(readFileSync(join(root, 'testing/runners.json'), 'utf8'))
const runner = (cfg.runners ?? []).find((r) => r.id === id)
if (!runner) {
  console.error(`모르는 러너: ${id}`)
  process.exit(2)
}
const r = spawnSync(process.execPath, ['--test', ...runner.tests.map((t) => join(root, t))], { cwd: root, stdio: 'inherit' })
process.exit(r.status ?? 1)
