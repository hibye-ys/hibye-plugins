// 표본 점검: samples/expect.json 의 표본마다 build-sample.sh 로 제출을 만들고 grade.mjs 결과를 기대와 맞춘다.
// 실행: node grader-assets/check-samples.mjs [표본 이름...]
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const assets = import.meta.dirname
const expect = JSON.parse(readFileSync(join(assets, 'samples/expect.json'), 'utf8'))
const only = process.argv.slice(2)
let bad = 0
for (const [name, spec] of Object.entries(expect)) {
  if (only.length && !only.includes(name)) continue
  const tmp = mkdtempSync(join(tmpdir(), 'sample-'))
  try {
    const work = join(tmp, 'work')
    const b = spawnSync('bash', [join(assets, 'build-sample.sh'), spec.overlay ?? name, work], { encoding: 'utf8' })
    if (b.status !== 0) throw new Error('build-sample 실패: ' + b.stdout + b.stderr)
    const args = [join(assets, 'grade.mjs'), work, '--json', join(tmp, 'g.json')]
    if (spec.trace) args.push('--trace', join(assets, 'samples', spec.trace))
    if (spec.arm) args.push('--arm', spec.arm)
    const g = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 1800000 })
    const results = JSON.parse(readFileSync(join(tmp, 'g.json'), 'utf8')).results
    const miss = []
    for (const r of results) {
      const want = spec.expect[r.id] ?? spec.expect['*']
      if (want && want !== r.status) miss.push(r.id + ' ' + r.status + '(기대 ' + want + '): ' + r.detail)
    }
    for (const id of Object.keys(spec.expect)) if (id !== '*' && !results.some((r) => r.id === id)) miss.push(id + ' 결과 없음')
    console.log((miss.length ? 'NG ' : 'OK ') + name + ' — ' + results.map((r) => r.id.split('-')[0] + ':' + r.status).join(' '))
    for (const m of miss) console.log('   ' + m)
    if (miss.length) {
      bad++
      if (g.status !== 0) console.log(g.stdout + g.stderr)
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
process.exit(bad ? 1 : 0)
