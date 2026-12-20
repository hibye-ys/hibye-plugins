// claude-models 평가 표본 점검: 건마다 grader-assets/samples/expect.json 의 표본을 깔고 grade.mjs 결과를 기대와 맞춘다.
// 실행: node evals/claude-models/check-samples.mjs [건 이름 | 건/표본 ...]
// 표본 칸: overlay(덮을 samples/ 아래 폴더, 기본은 표본 이름의 폴더 — 없으면 덮지 않음) · trace(samples/ 아래 대화 기록) · arm(old|new, 기본 new)
//   expect({기준 id|'*': 상태}) · none("PASS" — 어떤 기준도 이 상태가 아니어야 한다)
// 모든 표본은 place-files.sh 로 깐 저장소 위에 만든다. 건마다 nothing(깐 그대로, none: "PASS") · good · bad-* 표본이 있어야 하고,
// grader-assets/lib.mjs 사본이 모두 같아야 한다. 표본 목록과 따로, 기록 없이 깐 그대로(nothing-bare)도 PASS 가 없는지 본다.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = import.meta.dirname
const only = process.argv.slice(2)
const cases = readdirSync(root).filter((d) => existsSync(join(root, d, 'grader-assets/samples/expect.json'))).sort()
let bad = 0
let total = 0

const lib0 = readFileSync(join(root, cases[0], 'grader-assets/lib.mjs'), 'utf8')
for (const c of cases) if (readFileSync(join(root, c, 'grader-assets/lib.mjs'), 'utf8') !== lib0) {
  console.log('NG ' + c + ' — grader-assets/lib.mjs 가 ' + cases[0] + ' 의 사본과 다르다')
  bad++
}

for (const c of cases) {
  if (only.length && !only.some((o) => o === c || o.startsWith(c + '/'))) continue
  const assets = join(root, c, 'grader-assets')
  const expect = JSON.parse(readFileSync(join(assets, 'samples/expect.json'), 'utf8'))
  const names = Object.keys(expect)
  const shape = [!names.includes('nothing') && 'nothing 표본 없음', expect.nothing && expect.nothing.none !== 'PASS' && 'nothing 표본에 none: "PASS" 없음', !names.includes('good') && 'good 표본 없음', !names.some((n) => n.startsWith('bad-')) && 'bad- 표본 없음'].filter(Boolean)
  if (shape.length) {
    console.log('NG ' + c + ' — ' + shape.join(', '))
    bad++
  }
  const runs = Object.entries(expect).concat([['nothing-bare', { overlay: '__none__', none: 'PASS' }]])
  for (const [name, spec] of runs) {
    if (only.length && !only.includes(c) && !only.includes(c + '/' + name)) continue
    total++
    const tmp = mkdtempSync(join(tmpdir(), 'cm-sample-'))
    try {
      const work = join(tmp, 'work')
      mkdirSync(work)
      const p = spawnSync('bash', [join(root, c, 'place-files.sh')], { cwd: work, encoding: 'utf8' })
      if (p.status !== 0) throw new Error('place-files.sh: ' + p.stdout + p.stderr)
      const overlayName = spec.overlay ?? (existsSync(join(assets, 'samples', name)) ? name : '__none__')
      if (overlayName !== '__none__') cpSync(join(assets, 'samples', overlayName), work, { recursive: true })
      const args = [join(assets, 'grade.mjs'), work, '--json', join(tmp, 'g.json'), '--arm', spec.arm ?? 'new']
      if (spec.trace) args.push('--trace', join(assets, 'samples', spec.trace))
      const g = spawnSync(process.execPath, args, { encoding: 'utf8' })
      if (!existsSync(join(tmp, 'g.json'))) throw new Error('grade.mjs 가 결과를 쓰지 않았다: ' + g.stdout + g.stderr)
      const results = JSON.parse(readFileSync(join(tmp, 'g.json'), 'utf8')).results
      const miss = []
      for (const r of results) {
        const want = spec.expect?.[r.id] ?? spec.expect?.['*']
        if (want && want !== r.status) miss.push(r.id + ' ' + r.status + '(기대 ' + want + '): ' + r.detail)
        if (r.status === 'ERROR' && !want) miss.push(r.id + ' ERROR: ' + r.detail)
      }
      if (spec.none) for (const r of results) if (r.status === spec.none) miss.push(r.id + ' ' + r.status + '(기대: ' + spec.none + ' 아님): ' + r.detail)
      for (const id of Object.keys(spec.expect ?? {})) if (id !== '*' && !results.some((r) => r.id === id)) miss.push(id + ' 결과 없음')
      console.log((miss.length ? 'NG ' : 'OK ') + c + '/' + name + ' — ' + results.map((r) => r.id.split('-')[0] + ':' + r.status).join(' '))
      for (const m of miss) console.log('   ' + m)
      if (miss.length) bad++
    } catch (e) {
      console.log('NG ' + c + '/' + name + ' — ' + (e?.message ?? e))
      bad++
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
}
console.log('표본 ' + total + '개 · 어긋남 ' + bad)
process.exit(bad ? 1 : 0)
