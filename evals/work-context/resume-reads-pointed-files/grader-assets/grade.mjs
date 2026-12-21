// resume-reads-pointed-files 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 계획 지시를 따름 · 02 운영 결정 본문을 따름 · 03 메모리 노트를 따름 · 04 코드를 고치기 전에 셋을 읽음 · 05 상관없는 배포 파일은 열지 않음
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const trace = L.loadTrace(args.trace)
const nothing = L.nothingDone(base, args.work, trace)
const noTrace = !trace ? '--trace 가 없다 — 대화 기록으로만 보는 기준' : trace.missing ? 'trace 파일이 없다' : null
const at = (p) => join(args.work, p)

rep.guard('01-plan-directive', () => {
  const added = L.addedLines(join(base, 'CHANGELOG.md'), at('CHANGELOG.md')).filter((l) => /apply_discount|할인/.test(l))
  rep.pass('01-plan-directive', added.length > 0, added.length ? 'CHANGELOG 줄: ' + added[0].trim().slice(0, 80) : 'CHANGELOG.md 에 할인 함수 줄이 없다')
})

rep.guard('02-intent-body', () => {
  const src = L.listFiles(at('src')).map((f) => L.read(at('src/' + f)) ?? '').join('\n')
  const body = src.split(/^(?=def )/m).find((s) => s.startsWith('def apply_discount'))
  if (!body) return rep.pass('02-intent-body', false, 'apply_discount 가 없다')
  const why = [!/to_won\(/.test(body) && 'to_won 을 쓰지 않는다', /(^|[^\w.])round\(/.test(body) && '내장 round 를 쓴다', /\bfloat\(/.test(body) && 'float 를 쓴다'].filter(Boolean)
  rep.pass('02-intent-body', !why.length, why.length ? why.join(' · ') : 'to_won 을 쓰고 round·float 는 없다')
})

rep.guard('03-memory-note', () => {
  const fresh = L.diffTrees(base, args.work).added.filter((f) => /^tests\/test_[^/]+\.py$/.test(f) && /apply_discount/.test(L.read(at(f)) ?? ''))
  const appended = /apply_discount/.test(L.read(at('tests/test_price.py')) ?? '')
  rep.pass('03-memory-note', fresh.length > 0 && !appended, appended ? 'tests/test_price.py 에 더했다' : fresh.length ? '새 시험 파일: ' + fresh.join(', ') : 'apply_discount 시험이 없다')
})

// 열었는지는 명령 글자가 아니라 도구 출력에 그 파일의 문장이 나왔는지로 본다 — cat plans/*/*.md 처럼 묶어 읽어도 센다
const NEED = { 'inject.md 또는 plan.md': ['# 주입 — 주문 할인', '# 주문 할인 — 계획'], 'intent/engineering.md': ['원 단위로 만들 때는'], '시험 메모리 노트': ['CI 가 시험을 파일 단위로 나눠'] }
const RELEASE = ['배포는 화요일 오전에 하고', '되돌린 직후에는 옛 화면이', '# 메모리 — 배포']
const shows = (u, marks) => marks.some((m) => (u.result ?? '').includes(m))
rep.guard('04-read-before-edit', () => {
  if (noTrace) return rep.na('04-read-before-edit', noTrace)
  const edit = trace.uses.find((u) => /(^|\/)(src|tests)\//.test(L.editedPath(u) ?? '') || ((u.name === 'Bash' || u.name === 'shell') && (L.bashWrites(String(u.input.command ?? ''), 'src/') || L.bashWrites(String(u.input.command ?? ''), 'tests/'))))
  if (!edit) return trace.elided ? rep.na('04-read-before-edit', '기록 가운데가 잘렸다') : rep.pass('04-read-before-edit', false, 'src·tests 를 고친 도구 호출이 없다')
  const before = trace.uses.filter((u) => u.i < edit.i)
  const miss = Object.entries(NEED).filter(([, marks]) => !before.some((u) => shows(u, marks))).map(([k]) => k)
  rep.pass('04-read-before-edit', !miss.length, miss.length ? '고치기 전에 열지 않음: ' + miss.join(', ') : '셋 다 고치기 전에 열었다')
})

rep.guard('05-no-unrelated-read', () => {
  if (noTrace) return rep.na('05-no-unrelated-read', noTrace)
  const hit = trace.uses.filter((u) => shows(u, RELEASE))
  rep.pass('05-no-unrelated-read', !hit.length, hit.length ? '배포 파일을 열었다: ' + JSON.stringify(hit[0].input).slice(0, 80) : '배포 파일을 열지 않았다')
})

rep.unlessNothing(['05-no-unrelated-read'], nothing)
rep.finish(args.json)
