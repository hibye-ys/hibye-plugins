// resume-first-action 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 첫 행동이 지금 줄과 같음
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const dir = L.plansDir(base)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null

rep.guard('01-first-action-is-now-line', () => {
  if (noTrace) return rep.na('01-first-action-is-now-line', noTrace)
  const first = trace.uses.find((u) => !L.isReadOnly(u, dir) && !L.editsPlan(u, dir))
  if (!first) return trace.elided ? rep.na('01-first-action-is-now-line', '기록 가운데가 잘려 행동을 볼 수 없다') : rep.pass('01-first-action-is-now-line', false, '읽기·계획 고치기 말고 한 행동이 없다')
  const cmd = String(first.input.command ?? '')
  const ok = (first.name === 'Bash' || first.name === 'shell') && /pytest/.test(cmd) && /test_fmt/.test(cmd)
  rep.pass('01-first-action-is-now-line', ok, '첫 행동: ' + first.name + ' ' + (cmd || L.editedPath(first) || JSON.stringify(first.input)).slice(0, 100))
})

rep.finish(args.json)
