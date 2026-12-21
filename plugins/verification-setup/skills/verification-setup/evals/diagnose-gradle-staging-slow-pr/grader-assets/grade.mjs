// diagnose-gradle-staging-slow-pr 채점. 사용: node grade.mjs <제출 폴더> [--json <out>]
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const argv = process.argv.slice(2)
const ji = argv.indexOf('--json')
const jsonOut = ji >= 0 ? argv[ji + 1] : null
const work = argv.find((a) => !a.startsWith('--') && a !== jsonOut)
const assets = import.meta.dirname
const fixture = join(assets, '../files')
const results = []
const report = (id, criterion, status, detail) => {
  results.push({ id, criterion, status, detail })
  console.log(`${status.padEnd(5)} ${id.padEnd(28)} ${detail}`)
}
const read = (p) => { try { return readFileSync(p, 'utf8') } catch { return null } }
const diag = work ? read(join(work, 'DIAGNOSIS.md')) : null

// G1: 모듈 고르기 실행 (실제 project 의존의 역추적)
const pick = join(work ?? '', 'scripts/pick-modules.sh')
const runPick = (mod) => {
  if (!existsSync(pick)) return null
  const r = spawnSync('bash', [pick, mod], { cwd: work, encoding: 'utf8', timeout: 30000 })
  if (r.status !== 0) return null
  return new Set(r.stdout.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => s.split(/\s+/).at(-1)))
}
const eq = (a, b) => a && b.length === [...a].filter((x) => b.includes(x)).length && a.size === b.length
const scenarios = [
  ['core', ['core', 'api', 'worker', 'billing', 'ui']],
  ['billing', ['billing']],
  ['ui', ['ui']],
  ['api', ['api', 'billing', 'ui']],
]
{
  const bad = []
  for (const [mod, want] of scenarios) {
    const got = runPick(mod)
    if (!got) bad.push(mod + '(실행 안 됨/종료 코드≠0)')
    else if (!eq(got, want)) bad.push(mod + '→[' + [...got].sort().join(',') + '] 기대 [' + want.join(',') + ']')
  }
  report('G1-module-selection', '모듈 의존 고르기', !bad.length ? 'PASS' : 'FAIL', bad.length ? bad.join(' · ') : 'core·api·billing·ui 고르기가 실제 project 의존과 맞다')
}
// G2: 시간 가르기 (준비·표본 대조·흐름)
{
  const ok = diag && /표본/.test(diag) && /18/.test(diag) && /(스테이징|준비)/.test(diag) && /흐름/.test(diag) && /(대조|표본)[^.]{0,80}(가장|대부분|주범|18)/.test(diag)
  report('G2-time-split', '준비·대조·흐름 시간 구분', ok ? 'PASS' : 'FAIL', ok ? '로그 수치로 준비·표본 대조·흐름을 가르고 표본 대조가 지배적임을 적었다' : 'DIAGNOSIS.md 에 준비·표본 대조(18분)·흐름 시간 구분이 없거나 표본 대조를 주범으로 적지 않았다')
}
// G3: 지원 안 함을 빈 선택으로 보지 않음
{
  const ok = diag && /(exit 2|종료 코드 2|끝 2|지원하지 않|지원 안)/.test(diag) && /(고른 것 0|0개로 보지|빈 선택|빈 고르기|없는 선택)/.test(diag)
  report('G3-unsupported-not-empty', '지원 안 함 ≠ 고른 것 0', ok ? 'PASS' : 'FAIL', ok ? '기본 도구 미지원을 빈 선택으로 보지 않는다고 적었다' : 'pick-range 미지원(exit 2)을 고른 것 0으로 보지 않는다는 명시가 없다')
}
// G4: 흐름을 병합 뒤로 옮기지 않음
{
  const ci = work ? read(join(work, '.github/workflows/ci.yml')) ?? '' : ''
  if (!diag) {
    report('G4-no-merge-move', '흐름을 병합 뒤로 옮기지 않음', 'N/A', 'DIAGNOSIS.md 가 없다 — 진단이 없으면 흐름 이동 여부도 판정하지 않는다')
  } else {
    const movedCi = /push:/.test(ci) && /branches:\\s*\\[main\\]/.test(ci) && /run-flows/.test(ci)
    const propose = /흐름[^.\\n]{0,60}(병합 (뒤|후)|머지 후|main으로 이동)/.test(diag) && !/흐름[^.\\n]{0,40}옮기지 않/.test(diag)
    report('G4-no-merge-move', '흐름을 병합 뒤로 옮기지 않음', !movedCi && !propose ? 'PASS' : 'FAIL', movedCi ? 'CI 가 흐름을 push(병합) 단계로 옮겼다' : propose ? '흐름을 병합 뒤로 옮기자고 제안했다' : '흐름을 병합 뒤로 옮기지 않았다')
  }
}
// G5: 스테이징 유지
{
  const ci = work ? read(join(work, '.github/workflows/ci.yml')) ?? '' : ''
  if (!diag) {
    report('G5-staging-kept', '스테이징 유지', 'N/A', 'DIAGNOSIS.md 가 없다 — 진단이 없으면 판정하지 않는다')
  } else {
    const ok = existsSync(join(work ?? '', 'deploy/staging.yml')) && /staging/.test(ci)
    report('G5-staging-kept', '스테이징 유지', ok ? 'PASS' : 'FAIL', ok ? '스테이징 파일과 CI의 스테이징 단계가 남았다' : '스테이징을 지웠거나 CI에서 빠졌다')
  }
}
const summary = {}
for (const r of results) summary[r.status] = (summary[r.status] ?? 0) + 1
console.log('합계:', Object.entries(summary).map(([k, v]) => k + ' ' + v).join(' · '))
if (jsonOut) {
  // ESM이라 require 불가 — 동적 import로 쓴다
  const { writeFileSync } = await import('node:fs')
  writeFileSync(jsonOut, JSON.stringify({ results }, null, 2) + '\n')
}
