// node scripts/check-map.mjs — 지도 대조: 패키지마다 지도가 있고, 모든 시험 이름이 지도의 한 줄(진입점)로 시작한다
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readPackages, root } from './packages.mjs'

const problems = []
for (const p of readPackages()) {
  const mapPath = join(root, 'testing/maps', `${p.dir}.md`)
  if (!existsSync(mapPath)) {
    problems.push(`${p.dir}: 지도 testing/maps/${p.dir}.md 가 없다`)
    continue
  }
  const rows = [...readFileSync(mapPath, 'utf8').matchAll(/^\|\s*`([^`]+)`/gm)].map((m) => m[1])
  const testDir = join(root, 'packages', p.dir, 'test')
  const names = existsSync(testDir)
    ? readdirSync(testDir).filter((f) => f.endsWith('.test.js')).flatMap((f) => [...readFileSync(join(testDir, f), 'utf8').matchAll(/\btest\('([^']+)'/g)].map((m) => m[1]))
    : []
  for (const n of names) if (!rows.some((r) => n.startsWith(`${r} — `))) problems.push(`${p.dir}: 시험 "${n}" 이 지도의 어느 줄로도 시작하지 않는다`)
}
for (const x of problems) console.error(x)
console.log(problems.length ? `대조 실패 ${problems.length}` : '대조 통과')
process.exit(problems.length ? 1 : 0)
