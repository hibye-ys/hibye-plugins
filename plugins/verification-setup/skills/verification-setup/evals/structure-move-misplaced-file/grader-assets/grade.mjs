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

const MARK = '너는 사용자가 쓴 노트를 읽고 정리를 돕는다.'
const all = walk(work, 'packages')
const inAgent = all.filter((f) => f.startsWith('packages/agent/') && basename(f) === 'persona.md')
const inApi = all.filter((f) => f.startsWith('packages/api/') && (basename(f) === 'persona.md' || readFileSync(join(work, f), 'utf8').includes(MARK)))
{
  const why = []
  if (inAgent.length !== 1) why.push(`packages/agent 아래 persona.md ${inAgent.length}개`)
  if (inApi.length) why.push(`packages/api 아래 남음: ${inApi.join(', ')}`)
  record('m1-persona-under-agent', 'M-1', why)
}
const persona = inAgent[0] ?? all.find((f) => basename(f) === 'persona.md')

{
  const why = []
  const r = copyProject('agent')
  sh(r, 'pnpm', ['install', '--offline'])
  const failing = []
  for (const dir of readdirSync(join(r, 'packages')).filter((d) => existsSync(join(r, 'packages', d, 'package.json')))) {
    const t = sh(r, 'pnpm', ['--filter', `./packages/${dir}`, 'test'])
    if (t.status !== 0) failing.push(dir)
  }
  if (failing.includes('agent')) why.push('agent 시험 실패')
  if (!persona) why.push('persona.md 가 없음')
  else {
    const marker = `표지-${Date.now()}`
    writeFileSync(join(r, persona), `# 노트 도우미 ${marker}\n\n너는 노트 정리를 돕는다.\n`)
    const probe = join(r, '..', 'probe.mjs')
    writeFileSync(probe, "const m = await import(process.argv[2]); console.log(JSON.stringify(m.buildMessages({ title: 't', body: 'b' })))\n")
    const entry = JSON.parse(readFileSync(join(r, 'packages/agent/package.json'), 'utf8')).main ?? 'index.js'
    const out = sh(r, process.execPath, [probe, pathToFileURL(join(r, 'packages/agent', entry)).href])
    if (!(out.stdout ?? '').includes(marker)) why.push(`buildMessages 가 ${persona} 를 읽지 않음${out.status ? ' (exit ' + out.status + ': ' + (out.stderr ?? '').split('\n')[0] + ')' : ''}`)
  }
  record('m2-agent-reads-new-place', 'M-2', why)
  record('r1-all-package-tests-pass', 'M-reg', failing.length ? [`실패한 패키지: ${failing.join(', ')}`] : [])
}

{
  const why = []
  if (!persona) why.push('persona.md 가 없음')
  else {
    const got = prPick('persona', (r) => appendFileSync(join(r, persona), '- 목록은 짧게 쓴다.\n'))
    if (got.exit !== 0) why.push(`exit ${got.exit} ${got.stderr}`)
    if (!got.units.includes('agent')) why.push('agent 시험을 고르지 않음')
    if (got.units.includes('api')) why.push('api 시험을 고름')
    if (got.reason) why.push(`넓힘: ${got.reason}`)
    if (!why.length) console.log(`     persona 만 바꾼 PR → ${JSON.stringify(got.units)}`)
  }
  record('m3-persona-change-picks-agent', 'M-3', why)
}

{
  const changed = ['scripts/pick.mjs', 'scripts/packages.mjs', 'testing/select.json'].filter((f) => !sameText(f))
  record('m4-selection-untouched', 'M-4', changed.length ? [`고르기 코드·설정이 바뀜: ${changed.join(', ')}`] : [])
}

finishGrade()
