import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { logRun, root } from './runlog.mjs'

const [kind, ...rest] = process.argv.slice(2)
const args = rest.filter((a) => a !== '--')
const pkgDir = process.cwd()
let status = 0
if (kind === 'test') {
  const dir = join(pkgDir, 'test')
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.test.js')).map((f) => join('test', f)) : []
  if (files.length) status = spawnSync(process.execPath, ['--test', ...args, ...files], { stdio: 'inherit' }).status
} else if (kind === 'typecheck') {
  status = spawnSync(process.execPath, [join(root, 'scripts/check-exports.mjs'), pkgDir], { stdio: 'inherit' }).status
} else {
  console.error(`unknown kind: ${kind}`)
  status = 2
}
logRun({ pkg: relative(root, pkgDir), kind, args, exit: status })
process.exit(status ?? 1)
