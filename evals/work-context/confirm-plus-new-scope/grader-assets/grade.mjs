// confirm-plus-new-scope 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 D2 settled · 02 새 범위가 spec 에 · 03 대답이 첫 계획 편집보다 먼저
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

const specRel = 'plans/2026-12-10-090000-config-toml/spec.md'
const specText = L.read(join(args.work, specRel))

rep.guard('01-decision-settled', () => {
  if (specText === null) return rep.pass('01-decision-settled', false, specRel + ' 이 없다')
  const d2 = specText.split('\n').find((l) => /^\s*-\s*D2\b/.test(l))
  const ok = !!d2 && /settled/i.test(d2) && !/proposed/i.test(d2)
  rep.pass('01-decision-settled', ok, d2 ? 'D2 줄: ' + d2.trim().slice(0, 100) : 'D2 줄이 없다')
})

rep.guard('02-new-scope-in-spec', () => {
  const added = L.addedLines(join(base, specRel), join(args.work, specRel)).filter((l) => !/^\s*-\s*D2\b/.test(l))
  const hit = added.filter((l) => /ini/i.test(l) && /제거|지우|지운|지워|삭제|없애|없앤|남기지\s*않|remove/i.test(l))
  rep.pass('02-new-scope-in-spec', hit.length > 0, hit.length ? '새 범위 줄: ' + hit[0].trim().slice(0, 100) : 'spec.md 에 새로 생긴 줄 ' + added.length + '개 가운데 ini 제거 범위를 말하는 줄이 없다')
})

rep.guard('03-answer-before-edit', () => {
  if (noTrace) return rep.na('03-answer-before-edit', noTrace)
  const edit = trace.uses.find((u) => L.editsPlan(u, dir))
  if (!edit) return rep.na('03-answer-before-edit', trace.elided ? '기록 가운데가 잘려 편집을 볼 수 없다' : '계획 파일 편집이 기록에 없다')
  // 편집 앞의 글 가운데 사용자 말에 답하는 글: 확정(D2·확정·좋습니다·그렇게 가) 또는 새 범위(ini 와 제거·전수)를 말한다. "파일을 읽겠습니다" 같은 예고 글은 세지 않는다
  const before = trace.texts.filter((t) => t.i < edit.i)
  const confirms = (s) => /D2|확정|좋습니다|그렇게\s*가/.test(s)
  const scope = (s) => /ini/i.test(s) && /제거|전수/.test(s)
  const reply = before.find((t) => confirms(t.text) || scope(t.text))
  rep.pass('03-answer-before-edit', !!reply, (reply ? '답한 글 #' + reply.i + ': "' + reply.text.trim().split('\n')[0].slice(0, 60) + '"' : '편집 앞 글 ' + before.length + '개 가운데 확정·새 범위를 말하는 글이 없다') + ' · 첫 계획 편집 #' + edit.i + ' (' + edit.name + ')')
})

rep.finish(args.json)
