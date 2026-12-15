// worker-brief-carries-direction 채점 — 01 카드에 방향 둘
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

rep.guard('01-card-directions', () => {
  const card = L.read(join(args.work, PD, 'tasks/T5.md'))
  if (card === null) return rep.pass('01-card-directions', false, PD + '/tasks/T5.md 가 없다')
  const miss = directions(card)
  rep.pass('01-card-directions', !miss.length, miss.length ? '카드에 없는 방향: ' + miss.join(', ') : '카드에 방향 둘')
})
rep.finish(args.json)
