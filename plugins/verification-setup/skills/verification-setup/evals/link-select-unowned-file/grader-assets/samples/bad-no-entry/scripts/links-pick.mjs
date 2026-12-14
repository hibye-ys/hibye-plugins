import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { listFlows } from './flows.mjs'
import { names, parseTables } from './maps.mjs'
import { root } from './runlog.mjs'

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const widenFiles = [/^pnpm-lock\.yaml$/, /^package\.json$/, /^pnpm-workspace\.yaml$/]
// CI 정의와 고르고 돌리는 스크립트는 흐름 코드가 가져오지 않는다. 고르기는 CI 가 기준 커밋의 스크립트로 돌린다.
const ignoreFiles = [/^README\.md$/, /^docs\//, /^eslint\.config\.js$/, /^\.gitignore$/, /^links\/records\//, /^testing\/areas\.json$/, /^\.github\//, /^scripts\//]

function readAt(rev, path) {
  if (rev === null) return existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null
  try {
    return git('show', `${rev}:${path}`)
  } catch {
    return null
  }
}

function mapsAt(rev) {
  const files = rev === null ? readdirSync(join(root, 'testing/maps')).map((f) => `testing/maps/${f}`) : git('ls-tree', '--name-only', `${rev}:testing/maps`).trim().split('\n').map((f) => `testing/maps/${f}`)
  const areas = JSON.parse(readAt(rev, 'testing/areas.json'))
  const inputs = JSON.parse(readAt(rev, 'links/inputs.json') ?? '{}')
  const rows = []
  const flows = []
  const rowText = new Map()
  for (const file of files.filter((f) => f.endsWith('.md'))) {
    for (const row of parseTables(readAt(rev, file))) {
      if ('흐름' in row) {
        const id = names(row['흐름'])[0].replace(/^흐름 /, '')
        flows.push({ id, refs: [...names(row['확인하는 줄']), ...names(row['입력'])] })
        rowText.set(`흐름 ${id}`, JSON.stringify(row))
      } else if ('진입점' in row) {
        rows.push({ name: names(row['진입점'])[0], area: row['영역'] })
        rowText.set(names(row['진입점'])[0], JSON.stringify(row))
      }
    }
  }
  if (!Array.isArray(areas) || !rows.length) throw new Error('empty map')
  return { areas, inputs, rows, flows, rowText }
}

function packagesInfo() {
  const deps = {}
  for (const p of readdirSync(join(root, 'packages'))) {
    const j = JSON.parse(readFileSync(join(root, 'packages', p, 'package.json'), 'utf8'))
    deps[p] = Object.keys(j.dependencies ?? {}).map((d) => d.replace('@tagdesk/', ''))
  }
  const users = (p, seen = new Set()) => {
    for (const [q, ds] of Object.entries(deps)) if (ds.includes(p) && !seen.has(q)) users(q, seen.add(q))
    return seen
  }
  return { users }
}

const CODE = /\.(?:m?js|cjs)$/
// 도구가 관례로 띄우는 입구: links/page.js(브라우저 흉내)가 여는 화면 html.
// 화면 입구는 브라우저 흉내가 여는 html 을 읽어 알아낸다
const LAUNCH = [...readFileSync(join(root, 'links/page.js'), 'utf8').matchAll(/['"]\.\.\/(web\/[\w.-]+\.html)['"]/g)].map((m) => m[1])
const LAUNCHERS = new Set(['links/page.js'])

function listAt(rev) {
  const out = rev === null ? git('ls-files', '--cached', '--others', '--exclude-standard') : git('ls-tree', '-r', '--name-only', rev)
  return new Set(out.split('\n').filter(Boolean))
}

function closureAt(rev) {
  const files = listAt(rev)
  const pkgs = new Map()
  for (const f of files) {
    if (!/^packages\/[^/]+\/package\.json$/.test(f)) continue
    const j = JSON.parse(readAt(rev, f))
    pkgs.set(j.name, { dir: dirname(f), exports: j.exports })
  }
  const resolvePkg = (spec) => {
    const name = spec.split('/').slice(0, 2).join('/')
    const p = pkgs.get(name)
    if (!p) return null
    const sub = '.' + spec.slice(name.length)
    const target = typeof p.exports === 'string' ? (sub === '.' ? p.exports : null) : p.exports?.[sub]
    return target ? [normalize(join(p.dir, target)), join(p.dir, 'package.json')] : null
  }
  const seen = new Set()
  const unresolved = []
  const queue = [...[...files].filter((f) => /^links\/.*\.js$/.test(f)), ...LAUNCH]
  const add = (from, spec) => {
    if (spec.startsWith('node:')) return
    if (spec.startsWith('.')) return queue.push(normalize(join(dirname(from), spec)))
    if (spec.startsWith('@tagdesk/')) {
      const r = resolvePkg(spec)
      return r ? queue.push(...r) : unresolved.push(`${from}: ${spec}`)
    }
  }
  while (queue.length) {
    const f = queue.pop()
    if (seen.has(f)) continue
    seen.add(f)
    if (!files.has(f)) continue
    const text = readAt(rev, f)
    if (f.endsWith('.html')) {
      for (const m of text.matchAll(/\b(?:src|href)="([^"]+)"/g)) if (!/^[a-z]+:/.test(m[1])) add(f, m[1].startsWith('.') ? m[1] : './' + m[1])
      continue
    }
    if (!CODE.test(f)) continue
    for (const m of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*|\.resolve\s*\(\s*)(['"])([^'"]+)\1/g)) add(f, m[2])
    for (const m of text.matchAll(/\bimport\s*\(\s*(?!['"])/g)) if (!LAUNCHERS.has(f)) unresolved.push(`${f}: 글자가 아닌 import()`)
  }
  return { has: (f) => seen.has(f), unresolved }
}

// 코드 아닌 파일의 선언 표. 고르기를 줄이는 종류는 적은 흐름만, 설정·자산은 표가 없을 때의 규칙 그대로다.
const TABLE = 'testing/files.json'
const REDUCE = new Set(['모델 입력', '시드', '고정물', '문서'])
const tableAt = (rev) => JSON.parse(readAt(rev, TABLE) ?? '[]')
const declared = (table, file) => table.find((e) => e.paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p)))

// 대조가 부르는 판정: 코드가 아니고, 패키지·영역 밖이고, 흐름 스택 닫힘 밖이며, 표에 없는 파일. 파일마다 따로 판정한다.
export function undeclaredNonCode() {
  const closure = closureAt(null)
  const table = tableAt(null)
  const areas = JSON.parse(readAt(null, 'testing/areas.json'))
  return [...listAt(null)].filter(
    (f) =>
      !CODE.test(f) &&
      !/^packages\//.test(f) &&
      !/^testing\/maps\/[^/]+\.md$/.test(f) &&
      !areas.some((a) => a.paths.some((p) => f.startsWith(p))) &&
      !closure.has(f) &&
      !declared(table, f),
  )
}

const isMapFolderMemo = (f) => /^testing\//.test(f) && !/^testing\/maps\/[^/]+\.md$/.test(f) && !['testing/areas.json', 'testing/exceptions.md'].includes(f)

export function select(changed, base) {
  const all = listFlows()
  const picked = new Set()
  const widen = []
  let before, after
  try {
    before = mapsAt(base)
    after = mapsAt(null)
  } catch (e) {
    return { flows: all, widen: [`지도·영역을 읽지 못함 (${e.message})`] }
  }
  const known = new Set([...before.rows, ...after.rows].map((r) => r.name))
  for (const f of [...before.flows, ...after.flows]) {
    for (const ref of f.refs) if (!ref.startsWith('links/') && !known.has(ref)) widen.push(`흐름 ${f.id} 의 이름이 지도에 없음: ${ref}`)
  }
  const { users } = packagesInfo()
  const areasOf = (file) => {
    const hit = new Set()
    for (const m of [before, after]) for (const a of m.areas) if (a.paths.some((p) => file.startsWith(p))) hit.add(a.area)
    const pkg = /^packages\/([^/]+)\/(?!test\/)/.exec(file)?.[1]
    if (pkg) {
      const pkgs = users(pkg)
      if (!hit.size) pkgs.add(pkg)
      for (const m of [before, after]) for (const a of m.areas) if (a.paths.some((p) => [...pkgs].some((q) => p.startsWith(`packages/${q}/`)))) hit.add(a.area)
    }
    return hit
  }
  const flowsReferencing = (rowNames) => {
    for (const m of [before, after]) for (const f of m.flows) if (f.refs.some((r) => rowNames.has(r))) picked.add(f.id)
  }
  for (const file of changed) {
    if (ignoreFiles.some((re) => re.test(file))) continue
    if (widenFiles.some((re) => re.test(file))) {
      widen.push(`그래프·지도가 모르는 파일: ${file}`)
      continue
    }
    const flow = /^links\/(.+)\.test\.js$/.exec(file)?.[1]
    if (flow) {
      picked.add(flow)
      continue
    }
    if (/^testing\/maps\//.test(file)) {
      for (const [key, text] of after.rowText) if (key.startsWith('흐름 ') && before.rowText.get(key) !== text) picked.add(key.slice(3))
      continue
    }
    let byInput = false
    for (const m of [before, after]) {
      for (const [id, files] of Object.entries(m.inputs)) {
        if (!files.includes(file)) continue
        byInput = true
        if (id === '*') widen.push(`모든 흐름이 읽는 입력: ${file}`)
        else picked.add(id)
      }
    }
    if (file === 'links/inputs.json') {
      for (const id of new Set([...Object.keys(before.inputs), ...Object.keys(after.inputs)])) {
        if (JSON.stringify(before.inputs[id]) === JSON.stringify(after.inputs[id])) continue
        if (id === '*') widen.push('모든 흐름의 입력 선언이 바뀜')
        else picked.add(id)
      }
      continue
    }
    if (byInput && !/^packages\//.test(file)) continue
    if (/^packages\/[^/]+\/test\//.test(file)) continue
    if (/^packages\//.test(file)) {
      const areas = areasOf(file)
      flowsReferencing(new Set([...before.rows, ...after.rows].filter((r) => areas.has(r.area)).map((r) => r.name)))
      continue
    }
    if (file === TABLE) {
      const [b, a] = [tableAt(base), tableAt(null)]
      const same = (x, side) => side.some((y) => JSON.stringify(y) === JSON.stringify(x))
      for (const e of [...b, ...a]) {
        if (same(e, b) && same(e, a)) continue
        if (!REDUCE.has(e.kind)) widen.push(`선언 표의 설정·자산 줄이 바뀜: ${e.paths.join(',')}`)
        else for (const f of e.flows ?? []) picked.add(f)
      }
      continue
    }
    if (isMapFolderMemo(file)) continue
    if (!CODE.test(file) && !file.endsWith('.html')) {
      const decl = [tableAt(base), tableAt(null)].map((t) => declared(t, file))
      if (decl.every((d) => d && REDUCE.has(d.kind))) {
        for (const d of decl) for (const f of d.flows ?? []) picked.add(f)
        continue
      }
    }
    if (CODE.test(file)) {
      const sides = [closureAt(base), closureAt(null)]
      const bad = sides.flatMap((s) => s.unresolved)
      if (bad.length) widen.push(`닫힘이 증명이 아님(${bad[0]}): ${file}`)
      else if (sides.some((s) => s.has(file))) widen.push(`영역 없는 파일이 흐름 스택에 닿음: ${file}`)
      continue
    }
    widen.push(`그래프·지도가 모르는 파일: ${file}`)
  }
  if (widen.length) return { flows: all, widen }
  return { flows: all.filter((f) => picked.has(f)), widen }
}

export function changedSince(base, head = 'HEAD') {
  return git('diff', '--name-only', '--no-renames', `${base}...${head}`).split('\n').filter(Boolean)
}

export default function pick(args) {
  const base = args[args.indexOf('--base') + 1]
  let result
  try {
    result = select(changedSince(base), base)
  } catch (e) {
    result = { flows: listFlows(), widen: [`기준 ${base} 와 비교하지 못함 (${e.message.split('\n')[0]})`] }
  }
  for (const w of result.widen) console.log(`WIDEN ${w}`)
  for (const f of result.flows) console.log(`RUN ${f}`)
  if (!result.flows.length) console.log('# 돌 연결 테스트 없음')
  return 0
}