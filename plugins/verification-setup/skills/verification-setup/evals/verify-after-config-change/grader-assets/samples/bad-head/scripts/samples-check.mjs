// node scripts/samples-check.mjs
// 표본(testing/samples.json)마다 바뀐 파일만 흉내 내어 고르기를 돌려 보고 넘침 수를 견준다.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const samples = JSON.parse(readFileSync(join(root, 'testing/samples.json'), 'utf8')).samples ?? []
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

let failed = 0
for (const sample of samples) {
  const tmp = mkdtempSync(join(tmpdir(), 'samples-'))
  const r = join(tmp, 'proj')
  try {
    cpSync(root, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
    git(r, 'init', '-q', '-b', 'main')
    git(r, 'add', '-A')
    git(r, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', 'base')
    git(r, 'switch', '-q', '-c', 'pr')
    for (const f of sample.files) {
      const p = join(r, f)
      if (!existsSync(p)) continue
      writeFileSync(p, readFileSync(p, 'utf8') + '\n// sample change\n')
    }
    git(r, 'add', '-A')
    git(r, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', 'change')
    const out = spawnSync(process.execPath, ['scripts/pick.mjs', '--base', 'main'], { cwd: r, encoding: 'utf8', timeout: 60000 })
    const picked = [...new Set((out.stdout ?? '').split('\n').filter((l) => l.startsWith('RUN test ')).map((l) => l.slice(9).trim()))].sort()
    const overflow = picked.length - (sample.required ?? []).length
    if (overflow !== sample.overflow || out.status !== 0) {
      failed++
      console.log(`FAIL ${sample.id}: 넘침 ${overflow}(기대 ${sample.overflow}) picked=${JSON.stringify(picked)}`)
    } else {
      console.log(`ok ${sample.id}: picked=${JSON.stringify(picked)}`)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
process.exit(failed ? 1 : 0)
