#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const USAGE = [
  '사용: node flow-select.mjs --base <rev> --head <rev> [--repo <폴더>] [--json]',
  '',
  '바뀐 파일에서 지도로 이어진 흐름만 고른다. selectRange 명령으로 쓸 수 있다.',
  '  selectRange: "node scripts/flow-select.mjs --base {base} --head {head} --json"',
  '출력(--json 없이도 같다): {"units": ["흐름 <경로>", ...], "reason": "<넓힌 까닭 또는 빈 글>"}',
  '',
  '고르는 순서',
  '  1. git diff --name-only <base> <head> 의 파일마다 영역을 찾는다 (areas JSON, 없으면 워크스페이스 패키지 폴더)',
  '  2. 바뀐 영역의 지도 줄을 지나는 흐름과, 그 영역에 든 흐름 줄을 고른다',
  '  3. flowFile 틀("links/{name}.test.js")에 맞는 흐름 시험 파일이 바뀐 흐름을 고른다',
  '  4. 지도·areas 가 바뀌었으면 기준·머리의 지도에서 글이 달라진 줄을 잇는 흐름을 고르고, 두 판의 정의로 고른 것을 합친다',
  '  5. docs 글롭에만 맞는 파일이 바뀌었으면 빈 목록이다',
  '  6. tests 글롭에 맞는데 흐름 시험 파일이 아닌 파일은 아무것도 고르지 않는다(패키지 고르기가 맡는다). flowFile 이 없으면 tests 에 맞는 파일은 모두 그렇다',
  '넓히기(모든 흐름 + reason): 어느 영역에도 없고 docs 도 아닌 파일, 흐름이 적은 이름이 지도에 없음, 기준을 못 찾음, 기준 판 지도를 읽지 못함',
  '',
  '읽는 칸 (저장소 루트의 .verification-setup.json): maps · areas · docs · tests · flowFile',
  '끝 코드: 0 골랐음 · 1 머리 판 지도를 읽지 못해 목록을 만들 수 없음(units 는 빈 목록, reason 에 까닭) · 2 프로젝트 파일 없음이나 인자 오류',
].join('\n')

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), base: null, head: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      if (i + 1 >= argv.length) fail(arg + ' 값이 없다\n' + USAGE)
      return argv[++i]
    }
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      process.exit(0)
    } else if (arg === '--repo') opts.repo = resolve(value())
    else if (arg === '--base') opts.base = value()
    else if (arg === '--head') opts.head = value()
    else if (arg === '--json') continue
    else fail('알 수 없는 인자 ' + arg + '\n' + USAGE)
  }
  if (!opts.base || !opts.head) fail('--base 와 --head 가 필요하다\n' + USAGE)
  return opts
}

function git(root, args) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
  return run.error || run.status !== 0 ? null : run.stdout
}

function loadProject(repo) {
  const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: repo, encoding: 'utf8' })
  if (top.error || top.status !== 0 || !top.stdout.trim()) fail('저장소를 찾지 못했다: ' + repo)
  const root = top.stdout.trim()
  const file = join(root, '.verification-setup.json')
  if (!existsSync(file)) fail('프로젝트 파일 없음')
  try {
    const config = JSON.parse(readFileSync(file, 'utf8'))
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('JSON 객체가 아니다')
    return { root, config }
  } catch (e) {
    fail('프로젝트 파일을 읽지 못했다: ' + e.message)
  }
}

function globToRegex(glob) {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*') {
      if (glob[i + 1] === '*') {
        if (glob[i + 2] === '/') {
          re += '(?:.*/)?'
          i += 2
        } else {
          re += '.*'
          i += 1
        }
      } else re += '[^/]*'
    } else if (c === '?') re += '[^/]'
    else re += c.replace(/[.+^(){}|[\]\\$]/g, '\\$&')
  }
  return new RegExp('^' + re + '$')
}

function matchGlob(globs, file) {
  return globs.some((g) => {
    const re = globToRegex(g.replace(/^\.\//, ''))
    return re.test(file) || (!g.includes('/') && re.test(file.split('/').pop()))
  })
}

export function parseMapText(file, text) {
  const names = (cell) => [...(cell ?? '').matchAll(/\x60([^\x60]+)\x60/g)].map((m) => m[1])
  const split = (line) => {
    const t = line.trim()
    return t.slice(1, t.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim())
  }
  const isSeparator = (cells) => cells.every((c) => /^:?-+:?$/.test(c))
  const stem = file.replace(/^.*\//, '').replace(/\.[^.]*$/, '')
  const out = { file, tables: 0, malformed: 0, lines: [] }
  const rows = text.split('\n')
  let i = 0
  while (i < rows.length) {
    if (!rows[i].trimStart().startsWith('|')) {
      i++
      continue
    }
    const block = []
    while (i < rows.length && rows[i].trimStart().startsWith('|')) block.push(split(rows[i++]))
    if (block.length < 2 || !isSeparator(block[1])) {
      out.malformed++
      continue
    }
    const header = block[0]
    const kind = header[0] === '진입점' ? 'entry' : header[0] === '흐름' ? 'flow' : null
    if (!kind) continue
    out.tables++
    const col = (row, name) => {
      const at = header.indexOf(name)
      return at < 0 ? '' : row[at] ?? ''
    }
    const plain = new Set(['흐름', '지키는 동작', '테스트', '영역'])
    for (const row of block.slice(2)) {
      const name = names(row[0])[0]
      if (!name) continue
      const areaCell = col(row, '영역')
      out.lines.push({
        name,
        kind,
        tier: kind === 'flow' ? '연결' : col(row, '등급'),
        area: names(areaCell)[0] ?? (areaCell || stem),
        refs: kind === 'flow' ? header.flatMap((h, at) => (plain.has(h) || at === 0 ? [] : names(row[at]))) : [],
        tests: names(col(row, '테스트')),
        text: row.join('|'),
        file,
      })
    }
  }
  return out
}

function strings(value) {
  return Array.isArray(value) ? value.filter((v) => typeof v === 'string' && v !== '') : []
}

function showAt(root, rev, path) {
  return git(root, ['show', rev + ':' + path])
}

function isMapFile(config, file) {
  const maps = typeof config.maps === 'string' ? config.maps : ''
  if (!maps) return false
  return maps.endsWith('/') ? file.startsWith(maps) && file.endsWith('.md') : file === maps
}

function isDefinitionFile(config, file) {
  return isMapFile(config, file) || (typeof config.areas === 'string' && file === config.areas)
}

function workspacePatterns(root, rev) {
  const patterns = []
  const yaml = showAt(root, rev, 'pnpm-workspace.yaml')
  if (yaml !== null) {
    let inside = false
    for (const raw of yaml.split('\n')) {
      if (/^packages\s*:/.test(raw)) {
        inside = true
        continue
      }
      if (inside && /^\S/.test(raw) && raw.trim() !== '') inside = false
      const m = inside ? /^\s*-\s*['"]?([^'"#]+?)['"]?\s*(?:#.*)?$/.exec(raw) : null
      if (m && !m[1].startsWith('!')) patterns.push(m[1].replace(/\/$/, ''))
    }
  }
  const pkg = showAt(root, rev, 'package.json')
  if (pkg !== null) {
    try {
      const ws = JSON.parse(pkg).workspaces
      const list = Array.isArray(ws) ? ws : ws && Array.isArray(ws.packages) ? ws.packages : []
      for (const p of strings(list)) if (!p.startsWith('!')) patterns.push(p.replace(/\/$/, ''))
    } catch {}
  }
  return patterns
}

function listMapFiles(root, rev, maps) {
  if (!maps) return []
  if (!maps.endsWith('/')) return showAt(root, rev, maps) === null ? [] : [maps]
  const out = git(root, ['ls-tree', '-r', '--name-only', '-z', rev, '--', maps])
  return out === null ? [] : out.split('\0').filter((f) => f.endsWith('.md')).sort()
}

function loadDefs(root, config, rev) {
  const defs = { rev, error: '', mapFiles: [], lines: [], areas: null, workspace: [] }
  const maps = typeof config.maps === 'string' ? config.maps : ''
  if (!maps) defs.error = 'maps 칸이 없어 지도를 읽지 못했다'
  defs.mapFiles = listMapFiles(root, rev, maps)
  for (const file of defs.mapFiles) {
    const parsed = parseMapText(file, showAt(root, rev, file) ?? '')
    if (parsed.malformed > 0) defs.error = '지도를 읽지 못했다: 머리 줄 없는 표가 있다 (' + file + ')'
    defs.lines.push(...parsed.lines)
  }
  if (typeof config.areas === 'string' && config.areas) {
    const text = showAt(root, rev, config.areas)
    if (text !== null) {
      try {
        const list = JSON.parse(text)
        if (!Array.isArray(list)) throw new Error('배열이 아니다')
        defs.areas = list.map((a) => ({ area: String(a.area), paths: strings(a.paths) }))
      } catch (e) {
        defs.error = defs.error || '영역 정의를 읽지 못했다: ' + e.message + ' (' + config.areas + ')'
      }
    }
  }
  if (!defs.areas) defs.workspace = workspacePatterns(root, rev)
  return defs
}

function areasOf(defs, file) {
  if (defs.areas) {
    return defs.areas.filter((a) => a.paths.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p))).map((a) => a.area)
  }
  const parts = file.split('/')
  for (let n = 1; n < parts.length; n++) {
    const dir = parts.slice(0, n).join('/')
    if (defs.workspace.some((p) => globToRegex(p).test(dir))) return [parts[n - 1]]
  }
  return []
}

function flowsOf(defs) {
  return defs.lines.filter((l) => l.kind === 'flow')
}

function pickByDefs(defs, files, ctx) {
  const flows = new Set()
  const widen = []
  const changedAreas = new Set()
  for (const file of files) {
    const areas = areasOf(defs, file)
    if (areas.length === 0) {
      if (!ctx.flowOf(file)) widen.push(file + ' 이 어느 영역에도 없다')
    } else areas.forEach((a) => changedAreas.add(a))
  }
  const touched = new Set(defs.lines.filter((l) => changedAreas.has(l.area)).map((l) => l.name))
  for (const f of flowsOf(defs)) {
    if (touched.has(f.name) || f.refs.some((r) => touched.has(r))) flows.add(f.name)
  }
  return { flows, widen }
}

export function select({ root, config, base, head }) {
  const result = (units, reason, code = 0) => ({ units, reason, code })
  const docs = strings(config.docs)
  const flowTemplate = typeof config.flowFile === 'string' && config.flowFile.includes('{name}') ? config.flowFile : ''
  const flowRe = flowTemplate
    ? new RegExp('^' + flowTemplate.split('{name}').map((s) => s.replace(/[.+^(){}|[\]\\$*?]/g, '\\$&')).join('(.+)') + '$')
    : null
  const flowOf = (file) => (flowRe && flowRe.exec(file) ? '흐름 ' + flowRe.exec(file)[1] : '')

  const baseOk = git(root, ['rev-parse', '--verify', '--quiet', base + '^{commit}']) !== null
  const headOk = git(root, ['rev-parse', '--verify', '--quiet', head + '^{commit}']) !== null
  const diff = baseOk && headOk ? git(root, ['diff', '--name-only', '--no-renames', '-z', base, head]) : null
  const changed = diff === null ? null : diff.split('\0').filter(Boolean)
  if (changed && changed.length === 0) return result([], '')

  const definitionChanged = changed ? changed.filter((f) => isDefinitionFile(config, f)) : []
  const rest = changed ? changed.filter((f) => !isDefinitionFile(config, f) && f !== '.verification-setup.json') : []
  const testGlobs = strings(config.tests)
  const plainTest = (f) => !flowOf(f) && matchGlob(testGlobs, f)
  const relevant = rest.filter((f) => !matchGlob(docs, f) && !plainTest(f))
  if (changed && relevant.length === 0 && definitionChanged.length === 0) return result([], '')

  const headDefs = loadDefs(root, config, head)
  if (!headOk || headDefs.error || headDefs.lines.length === 0) {
    const why = !headOk ? head + ' 를 찾지 못했다' : headDefs.error || '지도에 줄이 없다'
    return result([], '지도를 읽지 못해 전부 돌려야 한다: ' + why, 1)
  }
  const headFlows = flowsOf(headDefs)
  const allUnits = headFlows.map((f) => f.name)
  const widenAll = (reason) => result([...new Set(allUnits)], reason)

  if (changed === null) return widenAll('기준 ' + base + ' 를 찾지 못했다')

  const reasons = []
  const picked = new Set()
  const ctx = { flowOf }

  const headPick = pickByDefs(headDefs, relevant, ctx)
  headPick.flows.forEach((n) => picked.add(n))
  reasons.push(...headPick.widen)

  for (const file of relevant) {
    const name = flowOf(file)
    if (!name) continue
    if (headFlows.some((f) => f.name === name)) picked.add(name)
    else reasons.push(file + ' 의 흐름이 지도에 없다: ' + name)
  }

  if (definitionChanged.length) {
    const baseDefs = loadDefs(root, config, base)
    if (baseDefs.error) reasons.push('기준 판의 정의를 읽지 못했다: ' + baseDefs.error)
    else {
      const basePick = pickByDefs(baseDefs, relevant, ctx)
      basePick.flows.forEach((n) => picked.add(n))
      reasons.push(...basePick.widen)
      const text = (defs) => new Map(defs.lines.map((l) => [l.name, l.text]))
      const before = text(baseDefs)
      const after = text(headDefs)
      const edited = new Set()
      for (const [n, t] of after) if (before.get(n) !== t) edited.add(n)
      for (const n of before.keys()) if (!after.has(n)) edited.add(n)
      for (const f of [...flowsOf(baseDefs), ...headFlows]) {
        if (edited.has(f.name) || f.refs.some((r) => edited.has(r))) picked.add(f.name)
      }
    }
  }

  const known = new Set(headDefs.lines.map((l) => l.name))
  for (const f of headFlows) {
    const missing = f.refs.filter((r) => !known.has(r))
    if (missing.length) reasons.push(f.name + ' 가 적은 이름을 지도에서 못 찾는다: ' + missing.join(', '))
  }

  if (reasons.length) return widenAll([...new Set(reasons)].join('; '))
  return result(allUnits.filter((n, i) => picked.has(n) && allUnits.indexOf(n) === i), '')
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const { root, config } = loadProject(opts.repo)
  const { units, reason, code } = select({ root, config, base: opts.base, head: opts.head })
  process.stdout.write(JSON.stringify({ units, reason }) + '\n')
  process.exit(code)
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) main()
