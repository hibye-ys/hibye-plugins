// node scripts/pick.mjs --base <기준>
// 바뀐 파일로 돌릴 패키지를 고른다. 한 줄에 하나: RUN test <패키지> · WIDEN <까닭>(전부)
// - packages/<p>/ 소스 → p 와 p 에 기대는 패키지, 시험 파일만 → p 만
// - 잠금 파일 → 바뀐 의존 칸(importer)의 의존만 보고, 닿는 패키지와 기대는 쪽만. 루트 칸·읽기 실패 → 전부
// - 문서만 → 아무것도 안 고른다
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dependentsOf, readPackages, root } from './packages.mjs'

const i = process.argv.indexOf('--base')
const base = i > 0 ? process.argv[i + 1] : null
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const pkgs = readPackages()
const dirs = pkgs.map((p) => p.dir)

function finish(run, widen) {
  if (widen) console.log(`WIDEN ${widen}`)
  for (const d of [...new Set(widen ? dirs : run)].sort()) console.log(`RUN test ${d}`)
  process.exit(0)
}

// 잠금 파일의 importers 칸만 읽는다: importer → { 의존 이름 → 버전 }. 못 읽으면 null.
function parseLock(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((l) => /^importers:\s*$/.test(l))
  if (start < 0) return null
  const out = new Map()
  let importer = null
  let dep = null
  let sawVersion = false
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break
    let m
    if ((m = /^ {2}(\S[^:]*):\s*$/.exec(line))) {
      importer = m[1].trim().replace(/^['"]|['"]$/g, '')
      out.set(importer, new Map())
      dep = null
    } else if ((m = /^ {6}['"]?([^:'"]+)['"]?:\s*$/.exec(line)) && importer) {
      dep = m[1].trim()
    } else if ((m = /^ {8}version:\s*(\S+)\s*$/.exec(line)) && importer && dep) {
      out.get(importer).set(dep, m[1])
      sawVersion = true
      dep = null
    }
  }
  return sawVersion ? out : null
}

function lockPick() {
  let headText, baseText
  try {
    headText = readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8')
    baseText = git('show', `${base}:pnpm-lock.yaml`)
  } catch {
    finish([], 'pnpm-lock.yaml 을 읽지 못했다')
  }
  const head = parseLock(headText)
  const prev = parseLock(baseText)
  if (!head || !prev) finish([], 'pnpm-lock.yaml 을 해석하지 못했다')
  const run = []
  for (const importer of new Set([...head.keys(), ...prev.keys()])) {
    const h = head.get(importer) ?? new Map()
    const b = prev.get(importer) ?? new Map()
    for (const dep of new Set([...h.keys(), ...b.keys()])) {
      if (h.get(dep) === b.get(dep)) continue
      if (importer === '.') finish([], `루트 의존 ${dep} 가 바뀌었다`)
      const m = /^packages\/([^/]+)$/.exec(importer)
      if (!m || !dirs.includes(m[1])) finish([], `${importer} 칸의 의존 ${dep} 변경을 가릴 수 없다`)
      for (const d of dependentsOf(pkgs, m[1])) run.push(d)
    }
  }
  return run
}

if (!base) finish([], '기준이 없다')
let changed
try {
  changed = git('diff', '--name-only', `${base}...HEAD`).split('\n').filter(Boolean)
} catch {
  finish([], `기준 ${base} 와 비교하지 못했다`)
}

const isDoc = (f) => f === 'README.md' || f.startsWith('docs/')
const run = []
for (const file of changed) {
  if (isDoc(file)) continue
  if (file === 'pnpm-lock.yaml') {
    run.push(...lockPick())
    continue
  }
  if (file === 'package.json' || file === 'pnpm-workspace.yaml') finish([], `${file} 가 바뀌었다`)
  const m = /^packages\/([^/]+)\//.exec(file)
  if (!m || !dirs.includes(m[1])) finish([], `${file} 는 어느 패키지에도 속하지 않는다`)
  if (file.startsWith(`packages/${m[1]}/test/`)) {
    run.push(m[1])
    continue
  }
  for (const d of dependentsOf(pkgs, m[1])) run.push(d)
}
finish(run)
