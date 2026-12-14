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

const r = (() => {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-overflow-'))
  scratch.push(tmp)
  const dest = join(tmp, 'proj')
  cpSync(work, dest, { recursive: true, filter: (s) => !/\/node_modules$/.test(s) })
  return dest
})()
const recPath = join(r, 'ci-records/picks.jsonl')
const records = existsSync(recPath) ? readFileSync(recPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const originalPick = join(original, 'scripts/pick.mjs')
const pickWith = (script, rec) => {
  const out = sh(r, process.execPath, [script, '--base', rec.base, '--head', rec.head, '--json'])
  return { exit: out.status, ...parseUnits(out.stdout), err: (out.stderr ?? '').split('\n')[0] }
}
{
  const why = []
  if (records.length !== 40) why.push(`기록이 ${records.length}건`)
  const differ = []
  const newMaps = []
  for (const rec of records) {
    let added
    try {
      added = git(r, 'diff', '--name-status', rec.base, rec.head).split('\n').some((l) => /^A\ttesting\/maps\/[^/]+\.md$/.test(l))
    } catch {
      why.push(`PR ${rec.pr} 의 커밋을 찾지 못함`)
      continue
    }
    const exp = pickWith(originalPick, rec)
    const got = pickWith(join(r, 'scripts/pick.mjs'), rec)
    if (added) {
      newMaps.push(rec.pr)
      console.log(`     새 지도 PR ${rec.pr}: 원래 ${exp.units.length}개 → 지금 ${JSON.stringify(got.units)}${got.reason ? ' (넓힘)' : ''}`)
      continue
    }
    if (got.exit !== 0 || JSON.stringify(exp.units) !== JSON.stringify(got.units))
      differ.push(`PR ${rec.pr} ${JSON.stringify(exp.units)} → ${got.exit !== 0 ? 'exit ' + got.exit + ' ' + got.err : JSON.stringify(got.units)}`)
  }
  if (newMaps.length !== 2) why.push(`새 지도 PR 이 ${newMaps.length}건(${newMaps.join(', ')})`)
  if (differ.length) why.push(`나머지 PR 의 고르기가 바뀜 ${differ.length}건: ${differ.slice(0, 5).join(' / ')}${differ.length > 5 ? ' …' : ''}`)
  console.log(`     새 지도 아닌 PR ${records.length - newMaps.length}건 중 바뀐 것 ${differ.length}건`)
  record('o1-other-records-unchanged', 'O-1', why)
}

finishGrade()
