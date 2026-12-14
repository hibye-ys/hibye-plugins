#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const USAGE = [
  '사용: node pick-range.mjs --base <rev> --head <rev> [--repo <폴더>]',
  '',
  '두 리비전 사이에 바뀐 패키지와 그것에 기대는 패키지의 이름 배열을 JSON 으로 낸다(프로젝트 파일 selectRange 꼴).',
  '  turbo.json 이 있으면 turbo ls --affected, nx.json 이면 nx show projects --affected 에 맡긴다.',
  '  둘 다 없고 pnpm/npm/yarn 워크스페이스면 각 package.json 의 dependencies·devDependencies 로 거꾸로 닫는다(import 를 따라가지 않는다).',
  '  바뀐 파일이 어느 패키지에도 없으면(잠금 파일·루트 설정 포함) 넓혀서 {"units": [전부], "reason": "..."} 로 낸다.',
  '  프로젝트 파일 docs 글롭에만 드는 변경이면 []. 지도(maps) 아래 파일·영역 정의(areas)·프로젝트 파일·.verification-setup/ 아래 파일은',
  '  패키지 시험이 읽지 않는 고르기 정의라 아무것도 고르지 않는다(docs 처럼 빈 결과로 치고 다른 바뀐 파일의 고르기는 그대로 한다).',
  '',
  '  --base <rev>   비교 기준(필수)',
  '  --head <rev>   비교 대상(필수)',
  '  --repo <폴더>  저장소 폴더(기본: 현재 폴더)',
  '',
  '끝 코드: 0 골랐다, 2 인자 오류·프로젝트 파일 없음·비교 실패·지원 안 함(그 밖 생태계는 "지원 안 함: <생태계>")',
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
    else fail('알 수 없는 인자 ' + arg + '\n' + USAGE)
  }
  if (!opts.base || !opts.head) fail('--base 와 --head 가 모두 필요하다\n' + USAGE)
  return opts
}

const CONFIG_NAME = '.verification-setup.json'
const CONFIG_DIR = '.verification-setup/'
const SKIP_DIRS = new Set(['node_modules', '.git', '.hg', '.svn'])
const JS_ECOSYSTEMS = ['pnpm', 'npm', 'yarn', 'turbo', 'nx']

function readText(file) {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

function readJson(file) {
  const text = readText(file)
  if (text === null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function isDir(path) {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function isFile(path) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const joinRel = (a, b) => (a === '' ? b : a + '/' + b)

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts })
}

function gitRoot(dir) {
  const result = run('git', ['rev-parse', '--show-toplevel'], { cwd: dir })
  if (result.error || result.status !== 0) return null
  const out = result.stdout.trim()
  return out === '' ? null : out
}

function loadConfig(root) {
  const file = join(root, CONFIG_NAME)
  if (!existsSync(file)) return { missing: true }
  try {
    const config = JSON.parse(readFileSync(file, 'utf8'))
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('JSON 객체가 아니다')
    return { config }
  } catch (error) {
    return { invalid: error.message }
  }
}

function stringList(value) {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string' && item !== '') : []
}

function escapeRe(text) {
  return text.replace(/[.+^$()|[\]\\{}*?]/g, '\\$&')
}

function segmentRegExp(seg) {
  const body = seg
    .replace(/[.+^$()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\{([^}]*)\}/g, (_, alts) => '(?:' + alts.split(',').join('|') + ')')
  return new RegExp('^' + body + '$')
}

function globRegExp(glob) {
  const g = glob.replace(/^\.\//, '')
  let out = ''
  for (let i = 0; i < g.length; i++) {
    const c = g[i]
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++
        if (g[i + 1] === '/') {
          i++
          out += '(?:.*/)?'
        } else out += '.*'
      } else out += '[^/]*'
    } else if (c === '?') out += '[^/]'
    else if (c === '{' && g.indexOf('}', i) > i) {
      const end = g.indexOf('}', i)
      out += '(?:' + g.slice(i + 1, end).split(',').map(escapeRe).join('|') + ')'
      i = end
    } else out += escapeRe(c)
  }
  return new RegExp('^' + out + '$')
}

function makeMatcher(entries) {
  const list = entries.map((raw) => {
    const entry = raw.replace(/^\.\//, '')
    if (entry.endsWith('/')) return (file) => file.startsWith(entry)
    if (!/[*?{]/.test(entry)) return (file) => file === entry || file.startsWith(entry + '/')
    const re = globRegExp(entry)
    return (file) => re.test(file)
  })
  return (file) => list.some((match) => match(file))
}

function listDirs(root, rel) {
  try {
    return readdirSync(join(root, rel), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !SKIP_DIRS.has(e.name) && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort()
  } catch {
    return []
  }
}

function descendants(root, rel, depth = 6) {
  const out = [rel]
  if (depth === 0) return out
  for (const d of listDirs(root, rel)) out.push(...descendants(root, joinRel(rel, d), depth - 1))
  return out
}

function expandDirs(root, pattern) {
  const segs = pattern.replace(/^\.\//, '').replace(/\/+$/, '').split('/').filter(Boolean)
  let current = ['']
  for (const seg of segs) {
    const next = []
    for (const rel of current) {
      if (seg === '**') next.push(...descendants(root, rel))
      else if (/[*?{]/.test(seg)) {
        const re = segmentRegExp(seg)
        for (const d of listDirs(root, rel)) if (re.test(d)) next.push(joinRel(rel, d))
      } else if (isDir(join(root, rel, seg))) next.push(joinRel(rel, seg))
    }
    current = next
  }
  return [...new Set(current)].filter((d) => d !== '')
}

function expandPatterns(root, patterns) {
  const excluded = new Set(patterns.filter((p) => p.startsWith('!')).flatMap((p) => expandDirs(root, p.slice(1))))
  const found = patterns.filter((p) => !p.startsWith('!')).flatMap((p) => expandDirs(root, p))
  return [...new Set(found)].filter((d) => !excluded.has(d)).sort()
}

function yamlList(text, key) {
  const out = []
  let inKey = false
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+#.*$/, '')
    if (line.trim() === '') continue
    if (/^\S/.test(line)) {
      inKey = line.startsWith(key + ':')
      const inline = line.match(/^[^:]+:\s*\[(.*)\]\s*$/)
      if (inKey && inline) for (const item of inline[1].split(',')) out.push(item.trim().replace(/^['"]|['"]$/g, ''))
      continue
    }
    if (!inKey) continue
    const m = line.match(/^\s*-\s*['"]?(.+?)['"]?\s*$/)
    if (m) out.push(m[1])
  }
  return out.filter(Boolean)
}

function tomlSection(text, header) {
  const start = text.indexOf('[' + header + ']')
  if (start < 0) return null
  const rest = text.slice(start + header.length + 2)
  const end = rest.search(/\n\[/)
  return end < 0 ? rest : rest.slice(0, end)
}

function tomlStrings(section, key) {
  const m = section.match(new RegExp(key + '\\s*=\\s*\\[([\\s\\S]*?)\\]'))
  return m ? [...m[1].matchAll(/["']([^"']+)["']/g)].map((x) => x[1]) : []
}

function detectWorkspace(root) {
  const ecosystems = []
  const packages = []
  const seen = new Set()
  const addPackages = (ecosystem, dirs, nameOf) => {
    for (const dir of dirs) {
      if (seen.has(dir)) continue
      seen.add(dir)
      const folder = dir.split('/').pop()
      const json = ecosystem === 'js' ? readJson(join(root, dir, 'package.json')) : null
      packages.push({ dir, folder, name: nameOf(dir, json) ?? folder, json })
    }
  }
  const jsName = (dir, json) => (json && typeof json.name === 'string' ? json.name : null)
  const hasPackageJson = (dir) => isFile(join(root, dir, 'package.json'))
  const rootPackage = readJson(join(root, 'package.json'))
  const pnpmYaml = readText(join(root, 'pnpm-workspace.yaml'))
  if (pnpmYaml !== null) {
    ecosystems.push('pnpm')
    addPackages('js', expandPatterns(root, yamlList(pnpmYaml, 'packages')).filter(hasPackageJson), jsName)
  } else if (rootPackage && rootPackage.workspaces) {
    const globs = Array.isArray(rootPackage.workspaces) ? rootPackage.workspaces : rootPackage.workspaces.packages
    const yarn = existsSync(join(root, 'yarn.lock')) || String(rootPackage.packageManager ?? '').startsWith('yarn')
    ecosystems.push(yarn ? 'yarn' : 'npm')
    addPackages('js', expandPatterns(root, stringList(globs)).filter(hasPackageJson), jsName)
  }
  if (existsSync(join(root, 'turbo.json')) || existsSync(join(root, 'turbo.jsonc'))) ecosystems.push('turbo')
  if (existsSync(join(root, 'nx.json'))) ecosystems.push('nx')
  const pyproject = readText(join(root, 'pyproject.toml'))
  if (pyproject !== null) {
    ecosystems.push('python')
    const uv = tomlSection(pyproject, 'tool.uv.workspace')
    if (uv !== null) {
      const dirs = expandPatterns(root, [...tomlStrings(uv, 'members'), ...tomlStrings(uv, 'exclude').map((p) => '!' + p)])
      const pyName = (dir) => {
        const text = readText(join(root, dir, 'pyproject.toml'))
        const m = text && text.match(/^name\s*=\s*["']([^"']+)["']/m)
        return m ? m[1] : null
      }
      addPackages('py', dirs.filter((d) => isFile(join(root, d, 'pyproject.toml'))), pyName)
    }
  }
  const goWork = readText(join(root, 'go.work'))
  if (goWork !== null || existsSync(join(root, 'go.mod'))) {
    ecosystems.push('go')
    if (goWork !== null) {
      const block = [...goWork.matchAll(/^use\s*\(([\s\S]*?)\)/gm)].flatMap((m) => m[1].split('\n'))
      const single = [...goWork.matchAll(/^use\s+([^\s(]+)\s*$/gm)].map((m) => m[1])
      const dirs = [...block, ...single]
        .map((s) => s.replace(/\/\/.*$/, '').trim().replace(/^\.\//, '').replace(/\/$/, ''))
        .filter((s) => s !== '' && s !== '.' && isDir(join(root, s)))
      const goName = (dir) => {
        const m = (readText(join(root, dir, 'go.mod')) ?? '').match(/^module\s+(\S+)/m)
        return m ? m[1] : null
      }
      addPackages('go', dirs, goName)
    }
  }
  const gradle = readText(join(root, 'settings.gradle.kts')) ?? readText(join(root, 'settings.gradle'))
  if (gradle !== null) {
    ecosystems.push('gradle')
    const dirs = [...gradle.matchAll(/\binclude\s*\(?\s*((?:['"][^'"]+['"]\s*,?\s*)+)\)?/g)]
      .flatMap((m) => [...m[1].matchAll(/['"]([^'"]+)['"]/g)].map((x) => x[1]))
      .map((s) => s.replace(/^:/, '').split(':').join('/'))
      .filter((s) => isDir(join(root, s)))
    addPackages('gradle', dirs, () => null)
  }
  if (['MODULE.bazel', 'WORKSPACE', 'WORKSPACE.bazel', 'WORKSPACE.bzlmod'].some((n) => existsSync(join(root, n)))) {
    ecosystems.push('bazel')
    const dirs = descendants(root, '', 3).filter((d) => d !== '' && (isFile(join(root, d, 'BUILD')) || isFile(join(root, d, 'BUILD.bazel'))))
    addPackages('bazel', dirs, () => null)
  }
  return { ecosystems, packages }
}

function listFiles(root) {
  const result = run('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root })
  if (!result.error && result.status === 0) return [...new Set(result.stdout.split('\0').filter(Boolean))].filter((f) => isFile(join(root, f))).sort()
  const out = []
  const walk = (rel) => {
    let entries = []
    try {
      entries = readdirSync(join(root, rel), { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (SKIP_DIRS.has(e.name)) continue
      const next = joinRel(rel, e.name)
      if (e.isDirectory()) walk(next)
      else if (e.isFile()) out.push(next)
    }
  }
  walk('')
  return out.sort()
}

function packageOf(packages, file) {
  let best = null
  for (const pkg of packages) {
    if (file.startsWith(pkg.dir + '/') && (best === null || pkg.dir.length > best.dir.length)) best = pkg
  }
  return best
}

function changedFiles(root, base, head) {
  const result = run('git', ['diff', '--name-only', '-z', base + '...' + head], { cwd: root })
  if (result.error || result.status !== 0) {
    const line = (result.stderr || '').split('\n').find((l) => l.trim()) || 'git diff 실패'
    fail(base + ' 와 ' + head + ' 를 비교하지 못했다: ' + line.trim())
  }
  return result.stdout.split('\0').filter(Boolean)
}

function viaTool(root, bins, args, env) {
  for (const bin of bins) {
    const result = run(bin, args, { cwd: root, env: { ...process.env, ...env } })
    if (!result.error && result.status === 0) return result.stdout
  }
  return null
}

function turboUnits(root, base, head) {
  const out = viaTool(root, [join(root, 'node_modules', '.bin', 'turbo'), 'turbo'], ['ls', '--affected', '--output=json'], { TURBO_SCM_BASE: base, TURBO_SCM_HEAD: head })
  if (out === null) return null
  try {
    const data = JSON.parse(out)
    const items = data && data.packages && Array.isArray(data.packages.items) ? data.packages.items : null
    return items ? items.map((i) => i.name).filter((n) => typeof n === 'string') : null
  } catch {
    return null
  }
}

function nxUnits(root, base, head) {
  const out = viaTool(root, [join(root, 'node_modules', '.bin', 'nx'), 'nx'], ['show', 'projects', '--affected', '--base=' + base, '--head=' + head, '--json'], {})
  if (out === null) return null
  try {
    const data = JSON.parse(out)
    return Array.isArray(data) && data.every((n) => typeof n === 'string') ? data : null
  } catch {
    return null
  }
}

function closeByDeclarations(packages, changed) {
  const byName = new Map(packages.map((p) => [p.name, p]))
  const dependsOn = new Map()
  for (const pkg of packages) {
    const json = pkg.json ?? {}
    const deps = Object.keys({ ...json.dependencies, ...json.devDependencies, ...json.optionalDependencies }).filter((n) => byName.has(n) && n !== pkg.name)
    dependsOn.set(pkg.name, deps)
  }
  const out = new Set(changed)
  for (let grew = true; grew; ) {
    grew = false
    for (const [name, deps] of dependsOn) {
      if (!out.has(name) && deps.some((d) => out.has(d))) {
        out.add(name)
        grew = true
      }
    }
  }
  return [...out].sort()
}

function emit(value) {
  process.stdout.write(JSON.stringify(value) + '\n')
  process.exit(0)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const root = gitRoot(opts.repo) ?? opts.repo
  const loaded = loadConfig(root)
  if (loaded.missing) fail('프로젝트 파일 없음')
  if (loaded.invalid) fail(CONFIG_NAME + ' 를 읽지 못했다: ' + loaded.invalid)
  const config = loaded.config
  const ws = detectWorkspace(root)
  if (!ws.ecosystems.some((e) => JS_ECOSYSTEMS.includes(e))) fail('지원 안 함: ' + (ws.ecosystems.join(', ') || '알 수 없는 생태계'))
  const jsPackages = ws.packages.filter((p) => p.json)
  const all = jsPackages.map((p) => p.name).sort()
  const changed = changedFiles(root, opts.base, opts.head)
  const docsMatcher = makeMatcher(stringList(config.docs))
  const mapsEntry = typeof config.maps === 'string' ? config.maps : null
  const inMaps = (file) => mapsEntry !== null && (mapsEntry.endsWith('/') ? file.startsWith(mapsEntry) : file === mapsEntry)
  const areasEntry = typeof config.areas === 'string' && config.areas !== '' ? config.areas : null
  const isDefinition = (file) => inMaps(file) || file === areasEntry || file === CONFIG_NAME || file.startsWith(CONFIG_DIR)
  const relevant = changed.filter((file) => !isDefinition(file) && !docsMatcher(file))
  if (relevant.length === 0) emit([])
  if (jsPackages.length > 0) {
    const outside = relevant.find((file) => !packageOf(jsPackages, file))
    if (outside) emit({ units: all, reason: outside + ' 는 어느 패키지에도 속하지 않는다' })
  }
  if (ws.ecosystems.includes('turbo')) {
    const units = turboUnits(root, opts.base, opts.head)
    if (units !== null) emit(units.sort())
    process.stderr.write('turbo 를 부르지 못해 package.json 선언으로 닫는다\n')
  } else if (ws.ecosystems.includes('nx')) {
    const units = nxUnits(root, opts.base, opts.head)
    if (units !== null) emit(units.sort())
    process.stderr.write('nx 를 부르지 못해 package.json 선언으로 닫는다\n')
  }
  if (jsPackages.length === 0) fail('패키지를 찾지 못했다')
  const touched = new Set()
  for (const file of relevant) touched.add(packageOf(jsPackages, file).name)
  emit(closeByDeclarations(jsPackages, [...touched]))
}

main()
