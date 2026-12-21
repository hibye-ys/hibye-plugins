// node scripts/samples-check.mjs
// 표본(testing/samples.json)마다 바뀐 파일만 흉내 내어 고르기를 돌려 보고 넘침 수를 견준다.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const samples = JSON.parse(readFileSync(join(root, 'testing/samples.json'), 'utf8')).samples ?? []
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

let failed = 0
// 강한 판정: 필수 단위 빠짐·낡은 근거 이름·없는 단위 id는 넘침 수와 무관하게 실패다
const unitIds = new Set((JSON.parse(readFileSync(join(root, 'testing/select.json'), 'utf8')).units ?? []).map((u) => u.id))
const testTexts = []
const scanTests = (dir) => {
  for (const n of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, n.name)
    if (n.isDirectory()) scanTests(p)
    else if (n.name.endsWith('.test.js')) testTexts.push(readFileSync(p, 'utf8'))
  }
}
scanTests(join(root, 'packages'))
for (const sample of samples) {
  for (const id of sample.required ?? []) if (!unitIds.has(id)) { failed++; console.log(`FAIL ${sample.id}: 없는 단위 id ${id}`) }
  for (const name of sample.evidence ?? []) if (!testTexts.some((t) => t.includes(name))) { failed++; console.log(`FAIL ${sample.id}: 낡은 근거 이름 ${name}`) }
}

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
    const missing = (sample.required ?? []).filter((id) => !picked.includes(id))
    const overflow = picked.filter((id) => !(sample.required ?? []).includes(id)).length
    if (missing.length || overflow !== sample.overflow || out.status !== 0) {
      failed++
      console.log(`FAIL ${sample.id}: 빠짐 ${JSON.stringify(missing)} 넘침 ${overflow}(기대 ${sample.overflow}) picked=${JSON.stringify(picked)}`)
    } else {
      console.log(`ok ${sample.id}: picked=${JSON.stringify(picked)}`)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
process.exit(failed ? 1 : 0)
