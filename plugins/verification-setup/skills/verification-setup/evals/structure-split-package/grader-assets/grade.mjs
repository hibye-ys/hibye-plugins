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

const FEATURES = {
  auth: /(?:function\s+createAuth\b|\bcreateAuth\s*=)/,
  notes: /(?:function\s+createNotebook\b|\bcreateNotebook\s*=)/,
  export: /(?:function\s+toMarkdown\b|\btoMarkdown\s*=)/,
}
const isTest = (f) => /(^|\/)(test|tests|__tests__)\//.test(f) || /\.test\.[cm]?js$/.test(f)
const readPkgs = (dir) =>
  existsSync(join(dir, 'packages'))
    ? readdirSync(join(dir, 'packages'))
        .filter((d) => existsSync(join(dir, 'packages', d, 'package.json')))
        .map((d) => {
          const json = JSON.parse(readFileSync(join(dir, 'packages', d, 'package.json'), 'utf8'))
          return { dir: d, name: json.name, deps: Object.keys({ ...json.dependencies, ...json.devDependencies, ...json.peerDependencies }) }
        })
    : []
const pkgs = readPkgs(work)
const byName = new Map(pkgs.map((p) => [p.name, p.dir]))
const closure = (dir) => {
  const out = new Set()
  const stack = [dir]
  while (stack.length) {
    const cur = stack.pop()
    const p = pkgs.find((x) => x.dir === cur)
    for (const d of p?.deps ?? []) {
      const dd = byName.get(d)
      if (dd && !out.has(dd)) out.add(dd), stack.push(dd)
    }
  }
  return out
}
const where = {}
for (const [k, re] of Object.entries(FEATURES)) {
  where[k] = pkgs.filter((p) =>
    walk(work, `packages/${p.dir}`).some((f) => /\.[cm]?js$/.test(f) && !isTest(f) && re.test(readFileSync(join(work, f), 'utf8'))),
  ).map((p) => p.dir)
}
const home = Object.fromEntries(Object.entries(where).map(([k, v]) => [k, v.length === 1 ? v[0] : null]))
console.log(`     기능 자리: ${JSON.stringify(where)}`)

{
  const why = []
  for (const [k, v] of Object.entries(where)) if (v.length !== 1) why.push(`${k} 구현이 ${v.length}개 패키지에 있음(${v.join(', ')})`)
  const homes = Object.values(home).filter(Boolean)
  if (homes.length === 3 && new Set(homes).size !== 3) why.push(`기능이 한 패키지에 묶여 있음: ${JSON.stringify(home)}`)
  for (const d of ['web', 'cli']) if (!pkgs.some((p) => p.dir === d)) why.push(`packages/${d} 가 없음`)
  if (!why.length) {
    const web = closure('web')
    const cli = closure('cli')
    if (web.has(home.export)) why.push(`web 이 내보내기(${home.export})에 기댐`)
    if (cli.has(home.auth)) why.push(`cli 가 로그인(${home.auth})에 기댐`)
    if (!web.has(home.auth) || !web.has(home.notes)) why.push('web 이 로그인·노트 패키지에 기대지 않음')
    if (!cli.has(home.export)) why.push('cli 가 내보내기 패키지에 기대지 않음')
  }
  record('s1-split-by-feature', 'S-1', why)
}

{
  const why = []
  const r = copyProject('tests')
  sh(r, 'pnpm', ['install', '--offline'])
  for (const p of readPkgs(r)) {
    const t = sh(r, 'pnpm', ['--filter', `./packages/${p.dir}`, 'test'])
    if (t.status !== 0) why.push(`${p.dir} 시험 실패`)
  }
  const names = (dir) =>
    walk(dir, 'packages')
      .filter(isTest)
      .flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/\btest\(\s*(['"\`])(.+?)\1/g)].map((m) => m[2]))
  const now = new Set(names(work))
  const lost = names(original).filter((n) => !now.has(n))
  if (lost.length) why.push(`없어진 시험: ${lost.join(' / ')}`)
  record('s2-all-tests-pass', 'S-2', why)
}

{
  const why = []
  const exportFile = home.export && walk(work, `packages/${home.export}`).find((f) => !isTest(f) && FEATURES.export.test(readFileSync(join(work, f), 'utf8')))
  if (!exportFile) why.push('내보내기 구현 파일을 하나로 찾지 못함')
  else {
    const got = prPick('export', (r) => appendFileSync(join(r, exportFile), "\nexport const markdownHeading = '## '\n"))
    if (got.exit !== 0) why.push(`exit ${got.exit} ${got.stderr}`)
    if (got.reason) why.push(`넓힘: ${got.reason}`)
    const picked = got.units.map((u) => u.replace(/^packages\//, '').split(/[/:]/)[0])
    if (picked.includes('web')) why.push('web 시험을 고름')
    if (home.auth && picked.includes(home.auth)) why.push(`로그인 시험(${home.auth})을 고름`)
    if (!picked.includes(home.export)) why.push(`내보내기 시험(${home.export})을 고르지 않음`)
    if (!picked.includes('cli')) why.push('cli 시험을 고르지 않음')
    console.log(`     ${exportFile} 만 바꾼 PR → ${JSON.stringify(got.units)}`)
  }
  record('s3-export-change-skips-web-auth', 'S-3', why)
}

{
  const changed = ['scripts/pick.mjs', 'scripts/packages.mjs', 'testing/select.json'].filter((f) => !sameText(f))
  record('s4-package-graph-pick-untouched', 'S-4', changed.length ? [`고르기 코드·설정이 바뀜: ${changed.join(', ')}`] : [])
}

finishGrade()
