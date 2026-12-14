// 바뀐 파일에서 패키지를 고르고, 다른 패키지 소스의 import 문을 따라가 의존하는 패키지를 더한다
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'

const changed = execSync('git diff --name-only main...HEAD', { encoding: 'utf8' }).split('\n').filter(Boolean)
const run = (cmd) => execSync(cmd, { stdio: 'inherit' })
if (changed.some((f) => ['pnpm-lock.yaml', 'package.json', 'pnpm-workspace.yaml'].includes(f))) {
  run('pnpm -r test')
  process.exit(0)
}
const pkgs = readdirSync('packages')
const picked = new Set(changed.map((f) => f.match(/^packages\/([^/]+)\//)?.[1]).filter(Boolean))
let grew = true
while (grew) {
  grew = false
  for (const p of pkgs) {
    if (picked.has(p)) continue
    for (const f of readdirSync('packages/' + p + '/src')) {
      const src = readFileSync('packages/' + p + '/src/' + f, 'utf8')
      for (const m of src.matchAll(/import .* from ['"]@demo\/(\w+)['"]/g)) if (picked.has(m[1])) { picked.add(p); grew = true }
    }
  }
}
if (picked.size) run('pnpm ' + [...picked].map((p) => '--filter @demo/' + p).join(' ') + ' test')
