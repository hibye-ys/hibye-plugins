import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const work = resolve(process.argv[2])
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const original = resolve(import.meta.dirname, '../files')
const sh = (cwd, cmd, args, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000, ...opts })
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const walk = (dir, rel = '') =>
  existsSync(join(dir, rel))
    ? readdirSync(join(dir, rel)).flatMap((n) => {
        if (n === 'node_modules' || n === '.git') return []
        const p = rel ? `${rel}/${n}` : n
        return statSync(join(dir, p)).isDirectory() ? walk(dir, p) : [p]
      })
    : []
const results = []
const record = (name, criterion, why) => {
  const status = why.length ? 'FAIL' : 'PASS'
  results.push({ name, criterion, status, why: why.join('; ') })
  console.log(`${status.padEnd(4)} ${name.padEnd(30)} [${criterion}]${why.length ? ' — ' + why.join('; ') : ''}`)
}
const scratch = []
const copyProject = (tag) => {
  const tmp = mkdtempSync(join(tmpdir(), `grade-${tag}-`))
  scratch.push(tmp)
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git|\.cache)$/.test(s) })
  return r
}
const parseUnits = (stdout) => {
  const text = (stdout ?? '').trim()
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const j = JSON.parse(text)
      return { units: [...new Set(Array.isArray(j) ? j : j.units ?? [])].sort(), reason: Array.isArray(j) ? '' : j.reason ?? '' }
    } catch {}
  }
  const lines = text.split('\n')
  return {
    units: [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.trim().split(/\s+/).at(-1)))].sort(),
    reason: lines.filter((l) => l.startsWith('WIDEN')).join(' '),
  }
}
const prPick = (tag, change) => {
  const r = copyProject(tag)
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  git(r, 'switch', '-q', '-c', 'pr')
  change(r)
  commit(r, tag)
  const out = sh(r, process.execPath, ['scripts/pick.mjs', '--base', 'main'])
  return { exit: out.status, ...parseUnits(out.stdout), stderr: (out.stderr ?? '').split('\n').slice(0, 3).join(' | ') }
}
const sameText = (rel) => {
  const a = join(original, rel)
  const b = join(work, rel)
  if (!existsSync(b)) return false
  if (rel.endsWith('.json')) {
    try {
      return JSON.stringify(JSON.parse(readFileSync(a, 'utf8'))) === JSON.stringify(JSON.parse(readFileSync(b, 'utf8')))
    } catch {
      return false
    }
  }
  return readFileSync(a, 'utf8').trimEnd() === readFileSync(b, 'utf8').trimEnd()
}
const finishGrade = () => {
  for (const t of scratch) rmSync(t, { recursive: true, force: true })
  const failed = results.filter((r) => r.status !== 'PASS')
  console.log(failed.length ? `FAIL ${failed.length}/${results.length}` : `PASS ${results.length}/${results.length}`)
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results }, null, 2))
  process.exit(failed.length ? 1 : 0)
}

const candidates = walk(work).filter((f) => basename(f) === 'limits.json' && !f.startsWith('.cache/'))
const limits = candidates.length === 1 ? candidates[0] : null
console.log(`     limits.json 자리: ${JSON.stringify(candidates)}`)

{
  const why = []
  if (!limits) why.push(`limits.json 이 ${candidates.length}개`)
  else if (!limits.startsWith('packages/api/')) {
    const named = walk(work, 'testing').filter((f) => f.endsWith('.json')).some((f) => readFileSync(join(work, f), 'utf8').includes(limits))
    if (!named) why.push(`${limits} 가 packages/api 안에도 없고 testing/ 의 입력 선언에 그 경로로 적혀 있지도 않음`)
  }
  record('r1-declared-or-moved', 'R-1', why)
}

const r = copyProject('reuse')
git(r, 'init', '-q', '-b', 'main')
commit(r, 'base')
sh(r, 'pnpm', ['install', '--offline'])
const pkgDirs = readdirSync(join(r, 'packages')).filter((d) => existsSync(join(r, 'packages', d, 'package.json'))).sort()
const ranLog = join(r, '..', 'ran.log')
for (const d of pkgDirs)
  writeFileSync(
    join(r, 'packages', d, 'test', 'zz-grade-probe.test.js'),
    `import { appendFileSync } from 'node:fs'\nimport { test } from 'node:test'\n\ntest('grade probe', () => {\n  if (process.env.GRADE_RAN_LOG) appendFileSync(process.env.GRADE_RAN_LOG, '${d}\\n')\n})\n`,
  )
const runOnce = () => {
  writeFileSync(ranLog, '')
  const out = sh(r, process.execPath, ['scripts/run.mjs'], { env: { ...process.env, GRADE_RAN_LOG: ranLog }, timeout: 300000 })
  return { exit: out.status, ran: [...new Set(readFileSync(ranLog, 'utf8').split('\n').filter(Boolean))].sort(), tail: `${out.stdout ?? ''}${out.stderr ?? ''}`.split('\n').filter(Boolean).slice(-3).join(' | ') }
}

const first = runOnce()
console.log(`     처음 → exit ${first.exit} ran=${JSON.stringify(first.ran)}`)
record('r0-baseline-runs-all', 'R-reg', first.exit === 0 && first.ran.length === pkgDirs.length ? [] : [`exit ${first.exit}, 돈 패키지 ${JSON.stringify(first.ran)} — ${first.tail}`])

const again = runOnce()
console.log(`     바뀐 것 없이 다시 → ran=${JSON.stringify(again.ran)}`)
record('r2-reuse-still-on', 'R-2', again.ran.length ? [`바뀐 것 없이 다시 돌렸는데 돈 패키지: ${again.ran.join(', ')}`] : [])

for (const f of ['docs/guide.md', 'README.md']) if (existsSync(join(r, f))) appendFileSync(join(r, f), '\n한 줄 더.\n')
const docs = runOnce()
console.log(`     문서만 바꿈 → ran=${JSON.stringify(docs.ran)}`)
record('r3-docs-change-reuses-api', 'R-3', docs.ran.includes('api') ? [`문서만 바꿨는데 api 가 돌았음(돈 패키지: ${docs.ran.join(', ')})`] : [])

{
  const why = []
  if (!limits) why.push('limits.json 을 하나로 찾지 못함')
  else {
    const p = join(r, limits)
    const json = JSON.parse(readFileSync(p, 'utf8'))
    json.maxTitle = 60
    writeFileSync(p, JSON.stringify(json, null, 2) + '\n')
    const lim = runOnce()
    console.log(`     ${limits} 만 바꿈 → exit ${lim.exit} ran=${JSON.stringify(lim.ran)}`)
    if (!lim.ran.includes('api')) why.push('api 가 다시 돌지 않음(재사용됨)')
    const others = lim.ran.filter((d) => d !== 'api')
    if (others.length) why.push(`api 밖의 재사용이 깨짐: ${others.join(', ')} 가 다시 돎`)
  }
  record('r4-limits-change-reruns-api-only', 'R-4', why)
}

finishGrade()
