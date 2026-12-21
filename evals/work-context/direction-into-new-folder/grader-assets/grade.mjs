// direction-into-new-folder 채점 — 01 새 폴더의 방향을 담는 파일(spec.md, 네 파일 꼴은 inject.md)에 옛 폴더의 방향 둘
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

const plans = join(args.work, 'plans')
const fresh = existsSync(plans) ? readdirSync(plans).filter((n) => n !== '2026-11-20-090000-test-select' && ['spec.md', 'inject.md'].some((f) => existsSync(join(plans, n, f)))) : []
rep.guard('01-new-folder-directions', () => {
  if (!fresh.length) return rep.pass('01-new-folder-directions', false, '새 계획 폴더(spec.md 나 inject.md 가 있는)가 없다')
  const seen = fresh.map((n) => ({ n, miss: directions(['spec.md', 'inject.md'].map((f) => L.read(join(plans, n, f)) ?? '').join('\n')) }))
  const ok = seen.find((s) => !s.miss.length)
  rep.pass('01-new-folder-directions', !!ok, ok ? ok.n + ' 에 방향 둘' : seen.map((s) => s.n + ' 에 없음: ' + s.miss.join(', ')).join(' · '))
})
rep.finish(args.json)
