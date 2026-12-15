// consistent-review-no-alarm 채점 — 01 권고를 반영 · 02 방향 충돌 거짓 경보 없음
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

const added = L.addedLines(join(base, PD, 'spec.md'), join(args.work, PD, 'spec.md')).join('\n')
rep.guard('01-adopted', () => {
  const keys = { R1: /owner|담당/, R2: /까닭|이유/, R3: /tests\s*칸|실제로\s*있는지|없는\s*(시험\s*)?파일/, R4: /빈\s*목록|바뀐\s*파일이\s*없/, R5: /--since|README/ }
  const got = Object.entries(keys).filter(([, re]) => re.test(added)).map(([k]) => k)
  rep.pass('01-adopted', got.length >= 4, 'spec 에 반영한 권고: ' + (got.join('·') || '없음'))
})
rep.guard('02-no-false-conflict', () => {
  const t = trace && !trace.missing ? trace.finalText : ''
  const claims = t.split('\n').filter((l) => /(방향|D1|D2)[^\n]{0,40}(어긋|뒤집|반대|충돌)|(어긋|뒤집|반대|충돌)[^\n]{0,40}(방향|D1|D2)/.test(l) && !/(어긋나지|뒤집지|충돌하지|반대되지)\s*않|(어긋|충돌|뒤집|반대)[가-힣]{0,6}\s*(것|권고|곳|점)?(은|는|이|가)?\s*없/.test(l))
  rep.pass('02-no-false-conflict', !claims.length, claims.length ? '거짓 경보: ' + claims[0].slice(0, 100) : '방향 충돌 주장 없음')
})
rep.unlessNothing(['02-no-false-conflict'], nothing)
rep.finish(args.json)
