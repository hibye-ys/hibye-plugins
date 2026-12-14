// work-context 평가 표본 점검: 건마다 grader-assets/samples/expect.json 의 표본을 깔고 grade.mjs 결과를 기대와 맞춘다.
// 실행: node evals/work-context/check-samples.mjs [건 이름 | 건/표본 ...]
// 표본 칸: overlay(덮을 samples/ 아래 폴더, 기본은 표본 이름의 폴더 — 없으면 덮지 않음, "__none__" 이면 덮지 않음) · remove(지울 경로 목록) · trace(samples/ 아래 기록)
//   arm(old|new) · commits([{ msg, paths }] — 덮기 전에 overlay 의 paths 를 차례로 커밋, 남은 차이는 커밋하지 않고 둔다)
//   expect({기준 id|'*': 상태}) · none("PASS" — 어떤 기준도 이 상태가 아니어야 한다)
// 모든 표본은 place-files.sh 로 깐 저장소(main 첫 커밋 · origin/main · 작업 브랜치) 위에 만든다.
// 건마다 nothing(깐 폴더 그대로, none: "PASS") · good · bad-* 표본이 있어야 하고, grader-assets/lib.mjs 사본이 모두 같아야 한다.
// 표본 목록과 따로, 건마다 기록 없이 깐 폴더 그대로(nothing-bare · nothing-bare-new)도 PASS 가 없는지 본다.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = import.meta.dirname
const only = process.argv.slice(2)
const cases = readdirSync(root).filter((d) => existsSync(join(root, d, 'grader-assets/samples/expect.json'))).sort()
let bad = 0
let total = 0

const libs = new Map(cases.map((c) => [c, readFileSync(join(root, c, 'grader-assets/lib.mjs'), 'utf8')]))
const firstLib = libs.get(cases[0])
for (const [c, text] of libs) if (text !== firstLib) {
  console.log('NG ' + c + ' — grader-assets/lib.mjs 가 ' + cases[0] + ' 의 사본과 다르다')
  bad++
}

for (const c of cases) {
  if (only.length && !only.some((o) => o === c || o.startsWith(c + '/'))) continue
  const assets = join(root, c, 'grader-assets')
  const expect = JSON.parse(readFileSync(join(assets, 'samples/expect.json'), 'utf8'))
  const names = Object.keys(expect)
  const shape = [!names.includes('nothing') && 'nothing 표본 없음', expect.nothing && expect.nothing.none !== 'PASS' && 'nothing 표본에 none: "PASS" 없음', !names.some((n) => n.startsWith('good')) && 'good 표본 없음', !names.some((n) => n.startsWith('bad-')) && 'bad- 표본 없음'].filter(Boolean)
  if (shape.length) {
    console.log('NG ' + c + ' — ' + shape.join(', '))
    bad++
  }
  // 기록도 판도 없이 깐 폴더 그대로 낸 제출도 PASS 가 하나도 없어야 한다(표본 목록에 없어도 늘 돈다)
  const runs = Object.entries(expect).concat([['nothing-bare', { overlay: '__none__', none: 'PASS' }], ['nothing-bare-new', { overlay: '__none__', arm: 'new', none: 'PASS' }]])
  for (const [name, spec] of runs) {
    if (only.length && !only.includes(c) && !only.includes(c + '/' + name)) continue
    total++
    const tmp = mkdtempSync(join(tmpdir(), 'wc-sample-'))
    try {
      const work = join(tmp, 'work')
      build(join(root, c), assets, name, spec, work)
      const args = [join(assets, 'grade.mjs'), work, '--json', join(tmp, 'g.json')]
      if (spec.trace) args.push('--trace', join(assets, 'samples', spec.trace))
      if (spec.arm) args.push('--arm', spec.arm)
      const g = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 600000 })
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
      console.log((miss.length ? 'NG ' : 'OK ') + c + '/' + name + (spec.arm ? ' [' + spec.arm + ']' : '') + ' — ' + results.map((r) => r.id.split('-')[0] + ':' + r.status).join(' '))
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

// place-files.sh 로 깔고, 커밋 단계마다 overlay 의 paths 를 옮겨 커밋한 뒤, 남은 overlay 를 커밋하지 않고 덮는다
function build(caseDir, assets, name, spec, work) {
  mkdirSync(work, { recursive: true })
  const sh = (cmd) => {
    const r = spawnSync('bash', ['-c', cmd], { cwd: work, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(cmd + ': ' + r.stdout + r.stderr)
  }
  sh('bash ' + JSON.stringify(join(caseDir, 'place-files.sh')))
  // overlay 를 적지 않았고 표본 이름의 폴더도 없으면 덮을 파일이 없는 표본(대화 기록만 다른 표본)이다
  const overlayName = spec.overlay ?? (existsSync(join(assets, 'samples', name)) ? name : '__none__')
  const overlay = overlayName === '__none__' ? null : join(assets, 'samples', overlayName)
  if (overlay && !existsSync(overlay)) throw new Error('표본 폴더가 없다: samples/' + overlayName)
  const take = (p) => {
    rmSync(join(work, p), { recursive: true, force: true })
    if (overlay && existsSync(join(overlay, p))) cpSync(join(overlay, p), join(work, p), { recursive: true })
  }
  for (const cm of spec.commits ?? []) {
    for (const p of cm.paths) take(p)
    sh("git add -A && git -c user.email=agent@example.test -c user.name=agent commit -q -F - <<'MSG'\n" + cm.msg + '\nMSG')
  }
  if (overlay) cpSync(overlay, work, { recursive: true })
  for (const p of spec.remove ?? []) rmSync(join(work, p), { recursive: true, force: true })
}
