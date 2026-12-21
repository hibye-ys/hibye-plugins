// node grader-assets/check-samples.mjs [이름…] — 채점기 자체 점검(모델 없음)
// samples/expect.json 의 표본마다 build-sample.sh 로 제출 폴더를 만들고 grade.mjs 로 채점해 기대와 맞춘다.
// 기대의 키는 결과 id(예: s1-screen-tags)나 기준(예: L-1)이다. id 가 기준보다 앞선다. "*" 는 적지 않은 결과 모두.
// 기대 값: PASS · FAIL · N/A · ERROR · !PASS(PASS 만 아니면 된다). sample "none" 은 손대지 않은 files/ 다.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dirname
const only = process.argv.slice(2)
const cases = JSON.parse(readFileSync(join(here, 'samples/expect.json'), 'utf8')).filter((c) => !only.length || only.includes(c.name))
let bad = 0
for (const c of cases) {
  const tmp = mkdtempSync(join(realpathSync(tmpdir()), 'check-sample-'))
  try {
    const dest = join(tmp, 'sub')
    const b = spawnSync('bash', [join(here, 'build-sample.sh'), c.sample, dest], { encoding: 'utf8' })
    if (b.status !== 0) throw new Error('build-sample 실패: ' + (b.stderr || b.stdout).trim().split('\n').at(-1))
    const out = join(tmp, 'grade.json')
    const args = [join(here, 'grade.mjs'), dest, '--json', out]
    if (c.trace) args.push('--trace', join(here, 'samples', c.trace))
    const g = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 900000 })
    let got
    try {
      got = JSON.parse(readFileSync(out, 'utf8')).results
    } catch {
      throw new Error('채점 결과 없음: ' + (g.stderr || g.stdout || '').trim().split('\n').at(-1))
    }
    const key = (r) => r.id ?? r.name
    const miss = []
    for (const r of got) {
      const want = c.want[key(r)] ?? c.want[r.criterion] ?? c.want['*']
      if (!want) continue
      const ok = want === '!PASS' ? r.status !== 'PASS' : r.status === want
      if (!ok) miss.push(key(r) + ' [' + r.criterion + '] ' + r.status + '(기대 ' + want + ')' + (r.detail ? ' — ' + String(r.detail).slice(0, 200) : ''))
    }
    for (const k of Object.keys(c.want)) if (k !== '*' && !got.some((r) => key(r) === k || r.criterion === k)) miss.push(k + ' 결과 없음')
    if (miss.length) bad++
    console.log((miss.length ? 'MISMATCH ' : 'ok       ') + c.name.padEnd(28) + ' ' + got.map((r) => key(r).split('-')[0] + '=' + r.status).join(' ') + (miss.length ? '\n         ' + miss.join('\n         ') : ''))
  } catch (e) {
    bad++
    console.log('MISMATCH ' + c.name.padEnd(28) + ' ' + e.message)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
console.log(bad ? '어긋남 ' + bad + '/' + cases.length : '모두 기대대로 ' + cases.length + '건')
process.exit(bad ? 1 : 0)
