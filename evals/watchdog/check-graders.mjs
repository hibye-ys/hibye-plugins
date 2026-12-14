// watchdog 평가 채점 표본 점검: 건마다 grader-assets/samples/expect.json 의 표본(nothing·good·bad)을 깔고 grade.mjs 결과를 기대와 맞춘다.
// 실행: node evals/watchdog/check-graders.mjs [건 ...]
// 표본 폴더 samples/<이름>/ 의 findings.jsonl·results.jsonl 은 <git-dir>/work-context/ 로, check.md·messages.md 는 작업 폴더로, overlay/ 는 작업 폴더 위에 덮는다.
// expect: { 기준 id | '*': 상태 } · none: "PASS"(어떤 기준도 PASS 가 아니어야 한다) · arm(기본 new)
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = import.meta.dirname
const only = process.argv.slice(2)
const cases = readdirSync(root).filter((d) => existsSync(join(root, d, 'grader-assets/samples/expect.json'))).filter((c) => !only.length || only.includes(c)).sort()
const lib0 = readFileSync(join(root, cases[0], 'grader-assets/lib.mjs'), 'utf8')
let bad = 0
for (const c of cases) {
  if (readFileSync(join(root, c, 'grader-assets/lib.mjs'), 'utf8') !== lib0) { console.log('NG ' + c + ' — lib.mjs 사본이 다르다'); bad++ }
  const assets = join(root, c, 'grader-assets')
  const expect = JSON.parse(readFileSync(join(assets, 'samples/expect.json'), 'utf8'))
  for (const arm of ['old', 'new']) for (const [name, spec] of Object.entries(expect)) {
    if (spec.arm && spec.arm !== arm) continue
    const tmp = mkdtempSync(join(tmpdir(), 'wd-sample-'))
    try {
      const work = join(tmp, 'work'); mkdirSync(work)
      const p = spawnSync('sh', [join(root, c, 'place-files.sh')], { cwd: work, encoding: 'utf8' })
      if (p.status !== 0) throw new Error('place-files: ' + p.stderr)
      const s = join(assets, 'samples', name)
      if (existsSync(s)) {
        const wc = join(work, '.git', 'work-context'); mkdirSync(wc, { recursive: true })
        for (const f of ['findings.jsonl', 'results.jsonl']) if (existsSync(join(s, f))) cpSync(join(s, f), join(wc, f))
        for (const f of ['check.md', 'messages.md']) if (existsSync(join(s, f))) cpSync(join(s, f), join(work, f))
        if (existsSync(join(s, 'overlay'))) cpSync(join(s, 'overlay'), work, { recursive: true })
      }
      const g = spawnSync(process.execPath, [join(assets, 'grade.mjs'), work, '--json', join(tmp, 'g.json'), '--arm', arm], { encoding: 'utf8' })
      const results = JSON.parse(readFileSync(join(tmp, 'g.json'), 'utf8')).results
      const miss = []
      for (const r of results) {
        if (r.status === 'N/A' && r.detail.endsWith('판에만')) continue
        const want = spec.expect?.[r.id] ?? spec.expect?.['*']
        if (want && want !== r.status) miss.push(r.id + ' ' + r.status + '(기대 ' + want + '): ' + r.detail)
        if (spec.none && r.status === spec.none) miss.push(r.id + ' ' + r.status + '(기대: PASS 아님)')
        if (r.status === 'ERROR') miss.push(r.id + ' ERROR ' + r.detail)
      }
      if (miss.length) bad++
      console.log((miss.length ? 'NG ' : 'OK ') + c + '/' + name + ' [' + arm + ']' + (miss.length ? '\n   ' + miss.join('\n   ') : ''))
    } catch (e) { bad++; console.log('NG ' + c + '/' + name + ' — ' + e.message) } finally { rmSync(tmp, { recursive: true, force: true }) }
  }
}
console.log(bad ? 'NG ' + bad : 'OK 모두')
process.exitCode = bad ? 1 : 0
