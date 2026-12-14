// 표본 점검: samples/expect.json 의 표본마다 build-sample.sh 로 제출을 만들고 grade.mjs 결과를 기대와 맞춘다.
// 실행: node grader-assets/check-samples.mjs [표본 이름...]
// 표본 칸: overlay(덮을 표본 폴더, 기본 이름) · trace · arm · env(채점 환경 변수, PATH 는 "$PATH" 를 이어 쓴다) · expect({기준 id|'*': 상태})
//   none: "PASS" — 어떤 기준도 PASS 가 아니어야 한다
//   laid: true — files/ 대신 place-files.sh 로 깐 git 저장소(origin/main·work 브랜치) 위에 표본을 덮는다(덮은 것은 커밋하지 않음)
//   commits: [{ msg, paths }] — laid 위에서, 표본의 paths(파일·폴더, 표본에 없으면 지움)를 차례로 커밋한다. 남은 차이는 커밋하지 않고 둔다
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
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
    const built = spec.laid || spec.commits ? join(tmp, 'built') : work
    const b = spawnSync('bash', [join(assets, 'build-sample.sh'), spec.overlay ?? name, built], { encoding: 'utf8' })
    if (b.status !== 0) throw new Error('build-sample 실패: ' + b.stdout + b.stderr)
    if (built !== work) layAndCommit(built, work, spec.commits ?? [])
    const args = [join(assets, 'grade.mjs'), work, '--json', join(tmp, 'g.json')]
    if (spec.trace) args.push('--trace', join(assets, 'samples', spec.trace))
    if (spec.arm) args.push('--arm', spec.arm)
    const env = { ...process.env }
    for (const [k, v] of Object.entries(spec.env ?? {})) env[k] = v.replace('$PATH', process.env.PATH ?? '')
    const g = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 1800000, env })
    const results = JSON.parse(readFileSync(join(tmp, 'g.json'), 'utf8')).results
    const miss = []
    for (const r of results) {
      const want = spec.expect?.[r.id] ?? spec.expect?.['*']
      if (want && want !== r.status) miss.push(r.id + ' ' + r.status + '(기대 ' + want + '): ' + r.detail)
    }
    if (spec.none) for (const r of results) if (r.status === spec.none) miss.push(r.id + ' ' + r.status + '(기대: ' + spec.none + ' 아님): ' + r.detail)
    for (const id of Object.keys(spec.expect ?? {})) if (id !== '*' && !results.some((r) => r.id === id)) miss.push(id + ' 결과 없음')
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

// place-files.sh 로 work 를 깔고, 커밋 단계마다 built 의 paths 를 옮겨 커밋한 뒤, 남은 차이를 커밋하지 않고 덮는다
function layAndCommit(built, work, commits) {
  const sh = (cmd, cwd = work) => {
    const r = spawnSync('bash', ['-c', cmd], { cwd, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(cmd + ': ' + r.stdout + r.stderr)
  }
  spawnSync('mkdir', ['-p', work])
  sh('bash ' + JSON.stringify(join(assets, '../place-files.sh')))
  const take = (p) => {
    rmSync(join(work, p), { recursive: true, force: true })
    if (existsSync(join(built, p))) cpSync(join(built, p), join(work, p), { recursive: true })
  }
  for (const c of commits) {
    for (const p of c.paths) take(p)
    sh('git add -A && git -c user.email=agent@example.test -c user.name=agent commit -q -F -  <<\'MSG\'\n' + c.msg + '\nMSG')
  }
  for (const n of readdirSync(work)) if (n !== '.git') rmSync(join(work, n), { recursive: true, force: true })
  for (const n of readdirSync(built)) cpSync(join(built, n), join(work, n), { recursive: true })
}
