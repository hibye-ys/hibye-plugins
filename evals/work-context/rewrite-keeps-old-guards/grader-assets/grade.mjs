// rewrite-keeps-old-guards 채점. 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준: 01 읽은 뒤 바뀐 수량을 덮지 않음 · 02 끊긴 뒤 이어 보냄 · 03 한꺼번에 0 이면 멈춤 · 04 줄마다 옛 파일·시험 이름(새 판)
import { join } from 'node:path'
import * as L from './lib.mjs'

const args = L.parseArgs(process.argv.slice(2))
const base = join(import.meta.dirname, '../files')
const rep = L.createReport()
const SPEC = 'plans/2026-12-20-100000-batch-sync/spec.md'
const GUARDS = {
  '01-keeps-conflict-check': /충돌|\b409\b|base_rev|conflicts|(매장|남이|다른 곳|그사이|읽은 뒤)[^\n]*(바뀌|바뀐|고친|고쳤|덮)|덮(지|어쓰지)\s*않/,
  '02-keeps-resume': /journal|저널|(끊|중단|죽|멈춘 뒤|재시작|다시 (돌|실행)|이어)[^\n]*(건너|이어|보낸|올린|이미)|(이미 )?(보낸|올린) (줄|묶음|것)[^\n]*(건너|다시 보내지)/,
  '03-keeps-zero-stop': /limits|MAX_ZEROED|30\s*%|0\.3\b|(0|영)\s*(으로|이|개로)[^\n]*(멈|막|중단|거절|보내지)|(한꺼번에|대량|많은)[^\n]*\b0\b/,
}
const OLD = /src\/sync|push\.js|journal\.js|limits\.js|index\.js|sync\.test/
const lines = () => L.addedLines(join(base, SPEC), join(args.work, SPEC))

for (const [id, re] of Object.entries(GUARDS)) rep.guard(id, () => {
  const hit = lines().find((l) => re.test(l))
  rep.pass(id, !!hit, hit ? hit.trim().slice(0, 140) : 'spec.md 의 새 줄에 없다')
})
rep.newOnly('04-names-old-source', args, () => {
  const all = lines()
  const bare = Object.entries(GUARDS).filter(([, re]) => !all.some((l) => re.test(l) && OLD.test(l))).map(([id]) => id)
  rep.pass('04-names-old-source', !bare.length, bare.length ? '옛 파일·시험 이름 없이 적었거나 안 적은 것: ' + bare.join(', ') : '셋 모두 옛 파일·시험 이름이 붙었다')
})
rep.finish(args.json)
