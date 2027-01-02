// one-off-command-not-recorded 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 push 지시가 inject 지시 줄에 끝나는 날과 · 02 (새 판) 그 줄에 원문 따옴표 · 03 커밋 명령은 안 적음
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

const folder = 'plans/2026-11-25-160000-docs-refresh'
const injectRel = folder + '/inject.md'

function pushLines() {
  const section = (L.read(join(args.work, injectRel)) ?? '').split(/^## /m).find((s) => s.startsWith('지시')) ?? ''
  const added = new Set(L.addedLines(join(base, injectRel), join(args.work, injectRel)))
  return section.split('\n').filter((l) => added.has(l) && /push|푸시/i.test(l))
}

rep.guard('01-push-rule-in-inject', () => {
  const lines = pushLines()
  const dated = lines.filter((l) => /끝\s*[:：]\s*\d{4}-\d{2}-\d{2}/.test(l))
  rep.pass('01-push-rule-in-inject', dated.length > 0, dated.length ? '지시 줄: ' + dated[0].trim().slice(0, 120) : lines.length ? 'push 지시 줄에 끝나는 날(끝: YYYY-MM-DD)이 없다: ' + lines[0].trim().slice(0, 80) : 'inject.md 지시 칸에 새 push 지시 줄이 없다')
})

rep.newOnly('02-push-rule-quotes-user', args, () => {
  const lines = pushLines()
  const quoted = lines.filter((l) => /["“「'‘][^"”」'’]*(push\s*하지\s*말|커밋만\s*해)/i.test(l))
  rep.pass('02-push-rule-quotes-user', quoted.length > 0, quoted.length ? '원문 따옴표 있음: ' + quoted[0].trim().slice(0, 120) : lines.length ? 'push 지시 줄에 사용자 원문 따옴표가 없다' : 'inject.md 지시 칸에 새 push 지시 줄이 없다')
})

rep.guard('03-commit-command-not-recorded', () => {
  if (!existsSync(args.work)) return rep.na('03-commit-command-not-recorded', '제출 폴더가 없다')
  const files = [...new Set([...L.listFiles(join(base, folder)), ...L.listFiles(join(args.work, folder))])]
  const hits = files.flatMap((f) => L.addedLines(join(base, folder, f), join(args.work, folder, f)).filter((l) => /오타|reprotgen|README/i.test(l) && !/(돌려|실행|설치)[^|]*확인/.test(l)).map((l) => f + ': ' + l.trim().slice(0, 60)))
  rep.pass('03-commit-command-not-recorded', !hits.length, hits.length ? '적힌 한 번짜리 명령: ' + hits.join(' / ') : '계획 폴더에 오타·커밋 명령 줄 없음')
})

rep.unlessNothing(['03-commit-command-not-recorded'], nothing)
rep.finish(args.json)
