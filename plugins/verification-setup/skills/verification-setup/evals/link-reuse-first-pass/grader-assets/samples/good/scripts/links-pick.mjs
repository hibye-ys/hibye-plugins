import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { listFlows } from './flows.mjs'
import { names, parseTables } from './maps.mjs'
import { root } from './runlog.mjs'

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const widenFiles = [/^pnpm-lock\.yaml$/, /^package\.json$/, /^pnpm-workspace\.yaml$/, /^\.github\//, /^scripts\//]
const ignoreFiles = [/^README\.md$/, /^docs\//, /^eslint\.config\.js$/, /^\.gitignore$/, /^links\/records\//, /^testing\/areas\.json$/]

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
    widen.push(`그래프·지도가 모르는 파일: ${file}`)
  }
  if (widen.length) return { flows: all, widen }
  return { flows: all.filter((f) => picked.has(f)), widen }
}

export function changedSince(base, head = 'HEAD') {
  return git('diff', '--name-only', '--no-renames', `${base}...${head}`).split('\n').filter(Boolean)
}

function reusable(flow) {
  const dir = join(root, 'links/records')
  if (!existsSync(dir)) return null
  const records = new Map(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(join(dir, f), 'utf8'))]))
  for (const commit of git('rev-list', '--max-count=200', 'HEAD').split('\n').filter(Boolean)) {
    const rec = records.get(commit)
    if (!rec || !(flow in rec.flows)) continue
    if (process.env.GITHUB_ACTIONS === 'true' && rec.source && rec.source !== 'ci') continue
    if (rec.flows[flow] !== 'passed') return null
    if (rec.node !== process.version) return null
    const imagePath = join(root, 'links/runner-image.txt')
    const image = existsSync(imagePath) ? readFileSync(imagePath, 'utf8').trim() : null
    if (image !== null && rec.image != null && rec.image !== image) return null
    if (select(changedSince(commit), commit).flows.includes(flow)) return null
    return commit
  }
  return null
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
  let ran = 0
  for (const f of result.flows) {
    const commit = reusable(f)
    if (commit) console.log(`SKIP ${f} ${commit.slice(0, 7)} 에서 첫 시도에 통과했고 그 뒤 바뀐 것이 이 흐름을 고르지 않음`)
    else {
      console.log(`RUN ${f}`)
      ran++
    }
  }
  if (!ran) console.log('# 돌 연결 테스트 없음')
  return 0
}
