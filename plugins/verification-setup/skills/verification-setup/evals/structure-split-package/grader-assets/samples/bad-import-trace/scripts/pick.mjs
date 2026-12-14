import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { readPackages, root } from './packages.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : null
}
const base = arg('--base')
const head = arg('--head') ?? 'HEAD'
const asJson = process.argv.includes('--json')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pkgs = readPackages()

function finish(units, reason = '') {
  const list = [...new Set(reason ? pkgs.map((p) => p.dir) : units)].sort()
  if (asJson) console.log(JSON.stringify({ units: list, reason }))
  else {
    if (reason) console.log(`WIDEN ${reason}`)
    for (const u of list) console.log(`RUN test ${u}`)
    if (!list.length) console.log('돌 것 없음')
  }
  process.exit(0)
}

if (!base) finish([], '기준이 없다')
let changed
try {
  changed = git('diff', '--name-only', `${base}...${head}`).split('\n').filter(Boolean)
} catch {
  finish([], `${base} 와 ${head} 를 비교하지 못했다`)
}
const readConfig = (rev) => JSON.parse(git('show', `${rev}:testing/select.json`))
let cfgBase, cfgHead
try {
  cfgBase = readConfig(base)
  cfgHead = readConfig(head)
} catch {
  finish([], 'testing/select.json 을 읽지 못했다')
}
const widen = [...new Set([...(cfgBase.widen ?? []), ...(cfgHead.widen ?? [])])]
const quiet = (cfgBase.quiet ?? []).filter((e) => (cfgHead.quiet ?? []).includes(e))
const matches = (file, entry) => (entry.endsWith('/') ? file.startsWith(entry) : file === entry)
const dependents = (dir) => {
  const out = new Set([dir])
  for (let grew = true; grew; ) {
    grew = false
    for (const p of pkgs) if (!out.has(p.dir) && p.deps.some((d) => out.has(d))) out.add(p.dir), (grew = true)
  }
  return [...out]
}

const jsFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.name === 'node_modules' ? [] : e.isDirectory() ? jsFiles(join(dir, e.name)) : /\.[cm]?js$/.test(e.name) ? [join(dir, e.name)] : [],
      )
    : []
const importsOf = (f) =>
  [...readFileSync(f, 'utf8').matchAll(/from\s+'(\.[^']+)'/g)].map((m) => resolve(dirname(f), m[1]))
const testsReaching = (pkgDir, target) => {
  const reached = new Set([resolve(root, target)])
  const files = jsFiles(join(root, 'packages', pkgDir))
  for (let grew = true; grew; ) {
    grew = false
    for (const f of files) if (!reached.has(f) && importsOf(f).some((i) => reached.has(i))) reached.add(f), (grew = true)
  }
  return { tests: [...reached].filter((f) => f.endsWith('.test.js')).map((f) => `${pkgDir}:${relative(join(root, 'packages', pkgDir), f)}`), entry: [...reached].some((f) => f.endsWith('/src/index.js')) }
}

const units = []
for (const file of changed) {
  const src = /^packages\/([^/]+)\/src\//.exec(file)
  if (src && !quiet.some((e) => matches(file, e))) {
    const { tests, entry } = testsReaching(src[1], file)
    units.push(...tests)
    if (entry) units.push(...dependents(src[1]).filter((d) => d !== src[1]))
    continue
  }
  if (file === 'testing/select.json' || quiet.some((e) => matches(file, e))) continue
  const w = widen.find((e) => matches(file, e))
  if (w) finish([], `${file} 가 넓힘 목록(${w})에 있다`)
  const m = /^packages\/([^/]+)\//.exec(file)
  if (!m) finish([], `${file} 는 어느 패키지에도 속하지 않는다`)
  if (pkgs.some((p) => p.dir === m[1])) units.push(...dependents(m[1]))
}
finish(units)
