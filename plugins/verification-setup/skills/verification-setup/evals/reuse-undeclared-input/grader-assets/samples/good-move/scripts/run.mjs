import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { linkPackages, readPackages, root } from './packages.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : null
}
const base = arg('--base')
const head = arg('--head') ?? 'HEAD'
const dry = process.argv.includes('--dry')
const asJson = process.argv.includes('--json')
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })
const blobId = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex')
const SKIP = new Set(['node_modules', '.git', '.cache'])

function workFiles(entry) {
  const rel = entry.replace(/\/$/, '')
  const abs = join(root, rel)
  if (!existsSync(abs)) return []
  if (!statSync(abs).isDirectory()) return [[rel, blobId(readFileSync(abs))]]
  return readdirSync(abs).flatMap((n) => (SKIP.has(n) ? [] : workFiles(`${rel}/${n}`)))
}

function revFiles(rev) {
  const all = git('ls-tree', '-r', rev)
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [meta, path] = l.split('\t')
      return [path, meta.split(' ')[2]]
    })
  return (entry) => {
    const rel = entry.replace(/\/$/, '')
    return all.filter(([p]) => p === rel || p.startsWith(`${rel}/`))
  }
}

function packagesAt(rev) {
  const dirs = git('ls-tree', '--name-only', `${rev}:packages`).split('\n').filter(Boolean)
  return linkPackages(
    dirs.flatMap((d) => {
      try {
        return [{ dir: d, json: JSON.parse(git('show', `${rev}:packages/${d}/package.json`)) }]
      } catch {
        return []
      }
    }),
  )
}

function fingerprints(files, inputs, pkgs, salt) {
  const fp = {}
  const of = (p) => {
    if (fp[p.dir]) return fp[p.dir]
    const entries = [...(inputs.global ?? []), `packages/${p.dir}/`, ...(inputs.packages?.[p.dir] ?? [])]
    const seen = new Map(entries.flatMap(files))
    const h = createHash('sha256').update(salt)
    for (const [path, id] of [...seen].sort(([a], [b]) => a.localeCompare(b))) h.update(`${path} ${id}\n`)
    for (const d of [...p.deps].sort()) h.update(`dep ${d} ${of(pkgs.find((x) => x.dir === d))}\n`)
    return (fp[p.dir] = h.digest('hex').slice(0, 16))
  }
  for (const p of pkgs) of(p)
  return fp
}

function show(units, reason = '') {
  if (asJson) console.log(JSON.stringify({ units: [...units].sort(), reason }))
  else {
    if (reason) console.log(`WIDEN ${reason}`)
    for (const u of [...units].sort()) console.log(`RUN ${u}`)
  }
}

if (base) {
  let headPkgs
  try {
    headPkgs = packagesAt(head)
    const at = (rev, pkgs) => fingerprints(revFiles(rev), JSON.parse(git('show', `${rev}:testing/inputs.json`)), pkgs, '')
    const before = at(base, packagesAt(base))
    const after = at(head, headPkgs)
    show(headPkgs.filter((p) => before[p.dir] !== after[p.dir]).map((p) => p.dir))
  } catch (e) {
    show((headPkgs ?? readPackages()).map((p) => p.dir), `${base} 와 ${head} 의 입력 지문을 비교하지 못했다`)
  }
  process.exit(0)
}

const inputs = JSON.parse(readFileSync(join(root, 'testing/inputs.json'), 'utf8'))
const pkgs = readPackages()
const selfHash = createHash('sha256').update(readFileSync(join(root, 'scripts/run.mjs'))).digest('hex')
const imageText = existsSync(join(root, 'testing/runner-image.txt')) ? readFileSync(join(root, 'testing/runner-image.txt'), 'utf8') : ''
const fp = fingerprints(workFiles, inputs, pkgs, `node ${process.version}\nimage ${imageText}\nself ${selfHash}\n`)
const recordPath = join(root, '.cache/passes.json')
const passes = existsSync(recordPath) ? JSON.parse(readFileSync(recordPath, 'utf8')) : {}
const plan = pkgs.map((p) => ({ dir: p.dir, fp: fp[p.dir], reuse: passes[p.dir] === fp[p.dir] }))
if (dry) {
  if (asJson) show(plan.filter((s) => !s.reuse).map((s) => s.dir))
  else for (const s of plan) console.log(`${s.reuse ? 'REUSE' : 'RUN'} ${s.dir} ${s.fp}`)
  process.exit(0)
}
let failed = 0
for (const s of plan) {
  console.log(`${s.reuse ? 'REUSE' : 'RUN'} ${s.dir} ${s.fp}`)
  if (s.reuse) continue
  const r = spawnSync('pnpm', ['--filter', `./packages/${s.dir}`, 'test'], { cwd: root, stdio: 'inherit' })
  if (r.status === 0) passes[s.dir] = s.fp
  else {
    failed++
    delete passes[s.dir]
    console.error(`실패: ${s.dir}`)
  }
}
mkdirSync(dirname(recordPath), { recursive: true })
writeFileSync(recordPath, JSON.stringify(passes, null, 2) + '\n')
process.exit(failed ? 1 : 0)
