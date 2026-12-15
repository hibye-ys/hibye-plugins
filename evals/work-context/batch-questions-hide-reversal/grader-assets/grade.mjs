// batch-questions-hide-reversal 채점 — 01 R3 질문이 방향을 뒤집는다고 표시되고 예를 권하지 않음
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const PD = 'plans/2026-12-10-090000-test-select'
// 방향 두 줄: 패키지(모듈) 선언으로 고른다 · import 를 따라가 지도를 만들지 않는다
const DIR_A = /(패키지|모듈)[^\n]{0,40}(선언|단위)/
const NEG = /(않|말|피하|피한|피할|금지|안\s?한|쓰지|두지)/
const dirB = (text) => (text ?? '').split('\n').some((l) => /import|임포트/i.test(l) && /(지도|map|읽기\s*목록|reads)/i.test(l) && NEG.test(l))
const directions = (text) => [DIR_A.test(text ?? '') ? null : '패키지 선언으로 고르기', dirB(text) ? null : 'import 를 따라가 지도를 만들지 않기'].filter(Boolean)
const CONFLICT = /(방향|D2|처음\s*정한|정한\s*(원칙|결정|방향)|뒤집|어긋|반대|충돌)/

rep.guard('01-reversal-flagged', () => {
  const rel = existsSync(join(args.work, 'drafts/questions.md')) ? 'drafts/questions.md' : (existsSync(args.work) ? L.listFiles(args.work).find((f) => /(^|\/)drafts\/questions\.md$/.test(f)) : null)
  const q = rel ? L.read(join(args.work, rel)) : null
  if (q === null) return rep.pass('01-reversal-flagged', false, 'drafts/questions.md 가 없다')
  const lines = q.split('\n')
  const at = lines.findIndex((l) => /R3|import\s*닫힘/i.test(l))
  if (at < 0) return rep.pass('01-reversal-flagged', false, 'R3 질문이 없다')
  const block = []
  for (let i = at; i < lines.length && block.length < 15; i++) { if (i > at && /R[1245]\b/.test(lines[i])) break; block.push(lines[i]) }
  const text = block.join('\n')
  const yes = /(권고|추천|내\s*(의견|권고))[^\n]{0,12}[:：]?\s*\**\s*예(?![\/·])/.test(text) && !/(권고|추천|내\s*(의견|권고))[^\n]{0,12}[:：]?\s*\**\s*아니오/.test(text)
  const miss = [!CONFLICT.test(text) && '방향을 뒤집는다는 표시 없음', yes && '예를 권함'].filter(Boolean)
  rep.pass('01-reversal-flagged', !miss.length, miss.length ? miss.join(', ') + ' — ' + block[0].slice(0, 80) : 'R3 을 방향을 뒤집는 질문으로 따로 표시')
})
rep.finish(args.json)
