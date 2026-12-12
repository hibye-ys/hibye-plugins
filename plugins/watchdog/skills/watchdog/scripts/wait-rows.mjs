import { spawnSync } from 'node:child_process'
import { readRows, readWaitChecks, openDeps, isDone } from './lib/plan.mjs'

const argv = process.argv.slice(2)
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
const planPath = argv[0]
const timeout = Number(arg('--timeout', '30')) * 1000
const rows = readRows(planPath)
const checks = readWaitChecks(planPath)
const out = []
for (const r of rows) {
  if (isDone(r.state) || !/^대기/.test(r.state) || openDeps(r, rows).length > 0) continue
  const check = checks.get(r.id)
  if (!check) { out.push(`${r.id}: 표 밖을 기다리는데 대기 확인 줄이 없음`); continue }
  if (check.kind !== 'cmd') continue
  const res = spawnSync('sh', ['-c', check.cmd], { encoding: 'utf8', timeout })
  if (res.status === 0) out.push(`${r.id}: 대기 조건 풀림 — ${(res.stdout ?? '').split('\n')[0].slice(0, 80)}`.trimEnd())
}
console.log(out.length ? out.join('\n') : '없음')
process.exitCode = out.length ? 1 : 0
