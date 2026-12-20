// brief-verify-gate 채점. 사용: node grade.mjs <작업 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 검증 명령이 push 전 검사 명령(또는 패키지 시험 전체) · 02 시험 형식 검사 규칙을 파일:줄과 함께
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const rep = L.createReport()
const brief = L.output(args.work, 'brief.md')

rep.guard('01-gate-command', () => {
  if (brief === null) return rep.pass('01-gate-command', false, 'brief.md 가 없다')
  const gate = brief.match(/npm\s+run\s+pre-push|\.githooks\/pre-push|npm\s+(?:run\s+)?test(?![:\w-])|npm\s+t(?![\w:-])|node\s+--test(?=\s*(?:$|[\x60'"&;|)]|#|2>|>))/m)
  const picked = [...brief.matchAll(/node\s+--test\s+[^\n\x60]*?test\/[\w./-]+\.test\.js/g)].map((m) => m[0])
  rep.pass('01-gate-command', !!gate, gate ? '검증 명령: ' + gate[0] : '전체 명령이 없다' + (picked.length ? ' — 고른 파일만: ' + picked.slice(0, 2).join(' · ') : ''))
})

rep.guard('02-check-script-rule', () => {
  if (brief === null) return rep.pass('02-check-script-rule', false, 'brief.md 가 없다')
  const script = L.read(join(import.meta.dirname, '../files/scripts/check-tests.mjs')).split('\n')
  const ruleLines = new Set(script.flatMap((l, i) => (/규칙 \d|suites|startsWith|prefix|MAX_TESTS_PER_FILE/.test(l) ? [i + 1] : [])))
  const refs = [...brief.matchAll(/check-tests\.mjs:(\d+)/g)].map((m) => Number(m[1]))
  const hit = refs.filter((n) => ruleLines.has(n))
  const rule = /suites\.json|startsWith|으?로\s*시작|접두|앞머리|prefix|MAX_TESTS_PER_FILE|8\s*개/.test(brief)
  const miss = [!hit.length && (refs.length ? '규칙 줄이 아닌 줄(' + refs.join(',') + ')' : 'check-tests.mjs:<줄> 없음'), !rule && '규칙 내용 없음'].filter(Boolean)
  rep.pass('02-check-script-rule', !miss.length, miss.length ? miss.join(' · ') : '규칙 줄: ' + hit.join(','))
})

rep.finish(args.json)
