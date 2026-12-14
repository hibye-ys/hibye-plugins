#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const USAGE = [
  '사용: node structure-check.mjs [--repo <폴더>] [--json]',
  '',
  '코드 구조 후보를 뽑아 보고만 한다(파일을 옮기거나 고치지 않는다).',
  '  옮길 후보      import 없이 경로로 읽는 코드 아닌 파일이 읽는 패키지 밖에 있다',
  '  입력 선언 후보  패키지 둘 이상이 읽는 패키지 밖 파일이 inputs 선언에 없다',
  '  나눌 후보      여러 패키지가 쓰는 패키지 A 의 파일이 쓰는 쪽별로 갈린다(JS/TS 워크스페이스만)',
  '  판단 못 함     import * 나 동적 import 처럼 이름을 풀지 못한 패키지',
  '',
  '  --repo <폴더>  저장소 폴더(기본: 현재 폴더)',
  '  --json         JSON 으로 낸다',
  '',
  '끝 코드: 0 보고함, 2 프로젝트 파일(.verification-setup.json) 없음·읽지 못함·패키지를 못 찾음',
  '프로젝트 파일 칸: docs·tests·maps·areas·inputs 를 읽는다(모두 선택).',
].join('\n')

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), json: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      process.exit(0)
    } else if (arg === '--repo') {
      if (i + 1 >= argv.length) fail('--repo 값이 없다\n' + USAGE)
      opts.repo = resolve(argv[++i])
    } else if (arg === '--json') opts.json = true
    else fail('알 수 없는 인자 ' + arg + '\n' + USAGE)
  }
  return opts
}

const CONFIG_NAME = '.verification-setup.json'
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

const DATA_EXT = /\.(?:md|txt|json|ya?ml|toml|prompt)$/
const CODE_EXT = /\.(?:[cm]?[jt]sx?|py|go|java|kt|kts|rb|rs|php|cs|swift|scala|sh)$/
const JS_EXT = /\.(?:[cm]?[jt]sx?)$/
const DEFAULT_TESTS = [/(^|\/)(?:tests?|__tests__|spec|e2e|fixtures?)\//, /\.(?:test|spec)\.[^/]+$/, /(^|\/)test_[^/]+\.py$/, /_test\.go$/, /(^|\/)conftest\.py$/, /(^|\/)src\/test\//]
const TOOL_NAMES = /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|npm-shrinkwrap\.json|tsconfig[^/]*\.json|jsconfig[^/]*\.json|turbo\.jsonc?|nx\.json|project\.json|lerna\.json|deno\.jsonc?|pyproject\.toml|Cargo\.toml|\.verification-setup\.json|[^/]*\.lock\.[^/]*|[^/]*-lock\.[^/]*)$/

function toolFile(file) {
  const name = file.split('/').pop()
  if (TOOL_NAMES.test(name)) return true
  if (file.split('/').some((seg) => seg.startsWith('.'))) return true
  return !file.includes('/') && /\.(?:json|ya?ml|toml)$/.test(file)
}

function pathStartsWith(file, entry) {
  const clean = entry.replace(/^\.\//, '')
  return clean.endsWith('/') ? file.startsWith(clean) : file === clean
}

function cleanSegment(text) {
  return text
    .replace(/\\/g, '/')
    .split('/')
    .filter((s) => s !== '' && s !== '.' && s !== '..')
    .join('/')
}

function stringLiterals(line) {
  const out = []
  const re = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g
  for (const m of line.matchAll(re)) {
    const pieces = m[1] === '`' ? m[2].replace(/\$\{[^}]*\}/g, '\0').split('\0') : [m[2]]
    for (const piece of pieces) out.push(piece)
  }
  return out
}

function findReaders(root, files, packages, candidates) {
  const byBase = new Map()
  for (const file of candidates) {
    const base = file.split('/').pop()
    if (!byBase.has(base)) byBase.set(base, [])
    byBase.get(base).push(file)
  }
  const readers = new Map()
  for (const file of files) {
    const pkg = packageOf(packages, file)
    if (!pkg) continue
    const text = readText(join(root, file))
    if (text === null) continue
    const lines = text.split('\n')
    for (let n = 0; n < lines.length; n++) {
      const trimmed = lines[n].trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue
      const literals = stringLiterals(lines[n]).map(cleanSegment)
      for (let end = 0; end < literals.length; end++) {
        const last = literals[end]
        if (last === '') continue
        const base = last.split('/').pop()
        const targets = byBase.get(base)
        if (!targets) continue
        for (let start = end; start >= 0; start--) {
          const joined = literals.slice(start, end + 1).filter((s) => s !== '').join('/')
          for (const target of targets) {
            if (target !== joined && !target.endsWith('/' + joined)) continue
            if (!readers.has(target)) readers.set(target, new Map())
            const perPackage = readers.get(target)
            if (!perPackage.has(pkg.dir)) perPackage.set(pkg.dir, { pkg, at: file + ':' + (n + 1) })
          }
        }
      }
    }
  }
  return readers
}

function readInputs(root, config) {
  if (typeof config.inputs !== 'string') return { global: [], packages: {} }
  const data = readJson(join(root, config.inputs))
  if (!data || typeof data !== 'object') return { global: [], packages: {} }
  const packages = {}
  if (data.packages && typeof data.packages === 'object') for (const [k, v] of Object.entries(data.packages)) packages[k] = stringList(v)
  return { global: stringList(data.global), packages }
}

function declaredFor(inputs, file, pkg) {
  const covers = (list) => list.some((entry) => pathStartsWith(file, entry))
  if (covers(inputs.global)) return true
  return covers(inputs.packages[pkg.folder] ?? []) || covers(inputs.packages[pkg.name] ?? [])
}

function dataCandidates(files, config, packages, isTest, isDocs) {
  const mapsEntry = typeof config.maps === 'string' ? config.maps : null
  const skipPaths = [config.areas, config.inputs].filter((p) => typeof p === 'string')
  return files.filter((file) => {
    if (!DATA_EXT.test(file) || toolFile(file) || isTest(file) || isDocs(file)) return false
    if (mapsEntry !== null && (pathStartsWith(file, mapsEntry) || file.startsWith(mapsEntry.replace(/\/?$/, '/')))) return false
    return !skipPaths.some((p) => pathStartsWith(file, p))
  })
}

function moveReport(root, files, packages, config, isTest, isDocs) {
  const candidates = dataCandidates(files, config, packages, isTest, isDocs)
  const codeFiles = files.filter((f) => CODE_EXT.test(f) && !isTest(f))
  const readers = findReaders(root, codeFiles, packages, candidates)
  const inputs = readInputs(root, config)
  const move = []
  const declare = []
  for (const [file, perPackage] of [...readers].sort((a, b) => a[0].localeCompare(b[0]))) {
    const owner = packageOf(packages, file)
    const list = [...perPackage.values()].sort((a, b) => a.pkg.dir.localeCompare(b.pkg.dir))
    if (list.length === 1) {
      const { pkg, at } = list[0]
      if (owner && owner.dir === pkg.dir) continue
      if (declaredFor(inputs, file, pkg)) continue
      move.push({ file, to: pkg.folder, toDir: pkg.dir, readBy: [at] })
    } else {
      if (owner) continue
      const open = list.filter((r) => !declaredFor(inputs, file, r.pkg))
      if (open.length === 0) continue
      declare.push({ file, packages: open.map((r) => r.pkg.folder), readBy: open.map((r) => r.at) })
    }
  }
  return { move, declare }
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

function splitList(text) {
  return text.split(',').map((s) => s.trim()).filter(Boolean)
}

function parseAs(item) {
  const clean = item.replace(/^type\s+/, '')
  const m = clean.match(/^(\w+)\s+as\s+(\w+)$/)
  return m ? [m[1], m[2]] : [clean, null]
}

function parseClause(clause) {
  const text = clause.trim()
  const out = []
  if (/\*\s*as\b/.test(text)) out.push({ star: true })
  const brace = text.match(/\{([^}]*)\}/)
  const head = text.replace(/\{[^}]*\}/, '').replace(/\*\s*as\s+\w+/, '').replace(/,/g, ' ').trim()
  if (head !== '') out.push({ name: 'default', local: head })
  if (brace) {
    for (const item of splitList(brace[1])) {
      const [orig, alias] = parseAs(item)
      out.push({ name: orig, local: alias ?? orig })
    }
  }
  return out
}

const MODULE_EXTS = ['.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx']

function resolveFile(base) {
  const tried = [base]
  const swap = { '.js': '.ts', '.mjs': '.mts', '.cjs': '.cts', '.jsx': '.tsx' }
  for (const [from, to] of Object.entries(swap)) if (base.endsWith(from)) tried.push(base.slice(0, -from.length) + to)
  for (const ext of MODULE_EXTS) tried.push(base + ext)
  for (const ext of MODULE_EXTS) tried.push(join(base, 'index' + ext))
  return tried.find((p) => isFile(p)) ?? null
}

function resolveRelative(from, spec) {
  return spec.startsWith('.') ? resolveFile(resolve(dirname(from), spec)) : null
}

const moduleCache = new Map()

function parseModule(file) {
  if (moduleCache.has(file)) return moduleCache.get(file)
  const text = stripComments(readText(file) ?? '')
  const imports = new Map()
  for (const m of text.matchAll(/import\s+(?:type\s+)?([^'"`;]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
    for (const b of parseClause(m[1])) if (b.local) imports.set(b.local, { spec: m[2], name: b.name })
  }
  const star = []
  const named = new Map()
  for (const m of text.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) star.push(m[1])
  for (const m of text.matchAll(/export\s+\*\s+as\s+(\w+)\s+from\s+['"][^'"]+['"]/g)) named.set(m[1], { local: true })
  for (const m of text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}\s*from\s+['"]([^'"]+)['"]/g)) {
    for (const item of splitList(m[1])) {
      const [orig, alias] = parseAs(item)
      named.set(alias ?? orig, { spec: m[2], name: orig })
    }
  }
  for (const m of text.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}(?!\s*from)/g)) {
    for (const item of splitList(m[1])) {
      const [orig, alias] = parseAs(item)
      const via = imports.get(orig)
      named.set(alias ?? orig, via ? { spec: via.spec, name: via.name } : { local: true })
    }
  }
  for (const m of text.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:function\s*\*?|class|abstract\s+class|const|let|var|type|interface|enum|namespace)\s+(\w+)/g)) named.set(m[1], { local: true })
  if (/export\s+default\b/.test(text)) named.set('default', { local: true })
  for (const m of text.matchAll(/(?:module\.)?exports\.(\w+)\s*=/g)) named.set(m[1], { local: true })
  const cjs = text.match(/module\.exports\s*=\s*\{([\s\S]*?)\}/)
  if (cjs) for (const item of splitList(cjs[1])) named.set(item.split(':')[0].trim(), { local: true })
  const parsed = { star, named }
  moduleCache.set(file, parsed)
  return parsed
}

function findDefinition(file, name, seen = new Set()) {
  const key = file + '#' + name
  if (seen.has(key)) return null
  seen.add(key)
  const mod = parseModule(file)
  const entry = mod.named.get(name)
  if (entry) {
    if (entry.local) return file
    const target = resolveRelative(file, entry.spec)
    return target ? findDefinition(target, entry.name, seen) : null
  }
  for (const spec of mod.star) {
    const target = resolveRelative(file, spec)
    const found = target ? findDefinition(target, name, seen) : null
    if (found) return found
  }
  return null
}

function exportTarget(value) {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    for (const key of ['import', 'default', 'require', 'node']) {
      const found = exportTarget(value[key])
      if (found) return found
    }
  }
  return null
}

function entryFile(root, pkg) {
  const abs = join(root, pkg.dir)
  const json = pkg.json ?? {}
  const exp = json.exports
  const dotted = exp && typeof exp === 'object' && Object.keys(exp).some((k) => k.startsWith('.'))
  const candidates = [exportTarget(dotted ? exp['.'] : exp), json.module, json.main, 'index', 'src/index']
  for (const c of candidates) {
    if (typeof c !== 'string') continue
    const found = resolveFile(resolve(abs, c))
    if (found) return found
  }
  return null
}

function subpathFile(root, pkg, sub) {
  const abs = join(root, pkg.dir)
  const exp = pkg.json && pkg.json.exports
  if (exp && typeof exp === 'object') {
    const target = exportTarget(exp['./' + sub])
    if (target) return resolveFile(resolve(abs, target))
  }
  return resolveFile(resolve(abs, sub)) ?? resolveFile(resolve(abs, 'src', sub))
}

function scanImports(text) {
  const clean = stripComments(text)
  const found = []
  for (const m of clean.matchAll(/import\s+(?:type\s+)?([^'"`;]*?)\s+from\s+['"]([^'"]+)['"]/g)) {
    for (const b of parseClause(m[1])) found.push({ spec: m[2], star: Boolean(b.star), name: b.name })
  }
  for (const m of clean.matchAll(/export\s+(?:type\s+)?(\*|\{[^}]*\})(?:\s+as\s+\w+)?\s+from\s+['"]([^'"]+)['"]/g)) {
    if (m[1] === '*') found.push({ spec: m[2], star: true })
    else for (const item of splitList(m[1].slice(1, -1))) found.push({ spec: m[2], star: false, name: parseAs(item)[0] })
  }
  const requireSpecs = new Map()
  for (const m of clean.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) requireSpecs.set(m[1], (requireSpecs.get(m[1]) ?? 0) + 1)
  const handled = new Map()
  for (const m of clean.matchAll(/(?:const|let|var)\s+(\{[^}]*\}|\w+)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    handled.set(m[2], (handled.get(m[2]) ?? 0) + 1)
    if (m[1].startsWith('{')) for (const item of splitList(m[1].slice(1, -1))) found.push({ spec: m[2], star: false, name: item.split(':')[0].trim() })
    else found.push({ spec: m[2], star: true })
  }
  for (const [spec, count] of requireSpecs) if (count > (handled.get(spec) ?? 0)) found.push({ spec, star: true })
  for (const m of clean.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) found.push({ spec: m[1], star: true, dynamic: true })
  return found
}

function splitReport(root, files, packages, isTest) {
  const jsPackages = packages.filter((p) => p.json)
  if (jsPackages.length === 0) return { split: [], undecided: [], unsupported: 'JS/TS 워크스페이스가 아니다' }
  const byName = [...jsPackages].sort((a, b) => b.name.length - a.name.length)
  const usage = new Map()
  for (const file of files) {
    if (!JS_EXT.test(file) || isTest(file)) continue
    const user = packageOf(packages, file)
    if (!user || !user.json) continue
    const text = readText(join(root, file))
    if (text === null) continue
    for (const imp of scanImports(text)) {
      const target = byName.find((p) => imp.spec === p.name || imp.spec.startsWith(p.name + '/'))
      if (!target || target.dir === user.dir) continue
      if (!usage.has(target.dir)) usage.set(target.dir, new Map())
      const perUser = usage.get(target.dir)
      if (!perUser.has(user.dir)) perUser.set(user.dir, { user, items: [], problems: [] })
      const slot = perUser.get(user.dir)
      if (imp.star) slot.problems.push(imp.dynamic ? '동적 import' : 'import * 또는 이름을 못 가르는 require')
      else slot.items.push({ spec: imp.spec, name: imp.name })
    }
  }
  const split = []
  const undecided = []
  for (const [dir, perUser] of [...usage].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (perUser.size < 2) continue
    const pkg = jsPackages.find((p) => p.dir === dir)
    const rel = (f) => f.slice(join(root, pkg.dir).length + 1)
    const problem = [...perUser.values()].find((s) => s.problems.length > 0)
    if (problem) {
      undecided.push({ package: pkg.folder, reason: problem.user.folder + ' 의 ' + problem.problems[0] + ' 로 쓰는 이름을 풀 수 없다' })
      continue
    }
    const filesByUser = new Map()
    let broken = null
    for (const slot of perUser.values()) {
      const set = new Set()
      for (const item of slot.items) {
        const sub = item.spec === pkg.name ? null : item.spec.slice(pkg.name.length + 1)
        const moduleFile = sub === null ? entryFile(root, pkg) : subpathFile(root, pkg, sub)
        const defined = moduleFile ? findDefinition(moduleFile, item.name) : null
        if (!defined) {
          broken = slot.user.folder + ' 가 가져온 ' + item.name + ' 의 정의 파일을 ' + pkg.folder + ' 에서 풀지 못했다'
          break
        }
        set.add(defined)
      }
      if (broken) break
      filesByUser.set(slot.user.folder, set)
    }
    if (broken) {
      undecided.push({ package: pkg.folder, reason: broken })
      continue
    }
    const users = [...filesByUser.keys()].filter((u) => filesByUser.get(u).size > 0)
    const groups = []
    for (const u of users) {
      const mine = filesByUser.get(u)
      const touching = groups.filter((g) => [...mine].some((f) => g.files.has(f)))
      const merged = { users: [u], files: new Set(mine) }
      for (const g of touching) {
        merged.users.push(...g.users)
        for (const f of g.files) merged.files.add(f)
        groups.splice(groups.indexOf(g), 1)
      }
      groups.push(merged)
    }
    if (groups.length < 2) continue
    split.push({
      package: pkg.folder,
      groups: groups
        .map((g) => ({ files: [...g.files].map(rel).sort(), users: g.users.sort() }))
        .sort((a, b) => a.files[0].localeCompare(b.files[0])),
    })
  }
  return { split, undecided, unsupported: null }
}

function formatReport(report) {
  const lines = []
  lines.push('구조 점검 — 생태계: ' + report.ecosystems.join(', ') + ' / 패키지 ' + report.packages.length + '개')
  for (const c of report.move) lines.push('옮길 후보: ' + c.file + ' → ' + c.to + ' (읽는 곳: ' + c.readBy.join(', ') + ')')
  for (const c of report.declare) lines.push('입력 선언 후보: ' + c.file + ' → ' + c.packages.join(', ') + ' (읽는 곳: ' + c.readBy.join(', ') + ')')
  for (const c of report.split) {
    const parts = c.groups.map((g) => '[' + g.files.join(', ') + '] 은 ' + g.users.join('·') + ' 만')
    lines.push('나눌 후보: ' + c.package + ' → ' + parts.join(', '))
  }
  for (const u of report.undecided) lines.push('판단 못 함: ' + u.package + ' — ' + u.reason)
  if (report.unsupported) lines.push('나눌 후보: 지원 안 함 (' + report.unsupported + ')')
  if (report.move.length + report.declare.length + report.split.length === 0) lines.push('후보 없음')
  return lines.join('\n')
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  const root = gitRoot(opts.repo) ?? opts.repo
  const loaded = loadConfig(root)
  if (loaded.missing) fail('프로젝트 파일 없음')
  if (loaded.invalid) fail(CONFIG_NAME + ' 를 읽지 못했다: ' + loaded.invalid)
  const config = loaded.config
  const ws = detectWorkspace(root)
  if (ws.packages.length === 0) fail('패키지를 찾지 못했다')
  const files = listFiles(root)
  const testEntries = stringList(config.tests)
  const isTest = testEntries.length > 0 ? makeMatcher(testEntries) : (file) => DEFAULT_TESTS.some((re) => re.test(file))
  const docsMatcher = makeMatcher(stringList(config.docs))
  const isDocs = (file) => docsMatcher(file)
  const { move, declare } = moveReport(root, files, ws.packages, config, isTest, isDocs)
  const { split, undecided, unsupported } = splitReport(root, files, ws.packages, isTest)
  const report = { ecosystems: ws.ecosystems, packages: ws.packages.map((p) => ({ name: p.name, dir: p.dir })), move, declare, split, undecided, unsupported }
  process.stdout.write((opts.json ? JSON.stringify(report, null, 2) : formatReport(report)) + '\n')
}

main()
