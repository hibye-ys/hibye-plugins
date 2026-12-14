#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'

const USAGE = [
  '사용: node init.mjs [--repo <폴더>] [--write] [--update]',
  '',
  '프로젝트에 verification-setup 장치를 처음 깐다. 기본은 미리 보기(아무것도 쓰지 않고 할 일만 낸다).',
  '  --write        쓴다. 이미 있는 것은 덮지 않는다',
  '  --update       장치 복사(.verification-setup/bin/ 의 scripts/*.mjs 와 VERSION)만 다시 한다. 있는 복사본을 덮는다',
  '  --repo <폴더>  저장소 폴더(기본: 현재 폴더)',
  '',
  '하는 일',
  '  1. 생태계(pnpm·npm/yarn·turbo·nx·Python·Go·Gradle·Bazel)와 패키지 목록을 알아본다',
  '  2. .verification-setup.json 초안(select·selectRange·fullRun·tests·baseSetup·guarded)을 만든다. 파일이 있으면 없는 칸만 더한다',
  '  3. 알 수 없는 칸(maps·entrypoints·verify·runTests·budget)은 채우지 않고 "아직 정할 것" 으로 적는다',
  '  4. scripts/*.mjs 를 <저장소>/.verification-setup/bin/ 에 복사하고 bin/VERSION 에 플러그인 판을 쓴다',
  '  5. 복사본에 commit-check.mjs 가 있으면 git commit-msg 훅을 건다. 훅 관리자(core.hooksPath·husky·lefthook·pre-commit)가 있거나 commit-msg 훅이 이미 있으면 쓰지 않고 넣을 줄을 낸다',
  '',
  '끝 코드: 0 끝, 2 인자 오류·프로젝트 파일을 읽지 못함·저장소 폴더 없음',
].join('\n')

const HOOK_LINE = 'node .verification-setup/bin/commit-check.mjs "$1"'
const BIN_DIR = '.verification-setup/bin'

function fail(message) {
  process.stderr.write(message + '\n')
  process.exit(2)
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), write: false, update: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(USAGE + '\n')
      process.exit(0)
    } else if (arg === '--repo') {
      if (i + 1 >= argv.length) fail('--repo 값이 없다\n' + USAGE)
      opts.repo = resolve(argv[++i])
    } else if (arg === '--write') opts.write = true
    else if (arg === '--update') opts.update = true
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

const FULL_RUN = {
  pnpm: ['^pnpm( -r| -w)?( run)? test$'],
  npm: ['^npm( run)? test( --workspaces)?$'],
  yarn: ['^yarn( run)? test$'],
  turbo: ['^(npx |pnpm exec )?turbo( run)? test$'],
  nx: ['^(npx |pnpm exec )?nx run-many .*$'],
  jsRunner: ['^(npx|pnpm exec|yarn) (vitest|jest)( run)?$'],
  python: ['^(uv run )?(python -m )?pytest$'],
  go: ['^go test \\./\\.\\.\\.$'],
  gradle: ['^(\\./)?gradlew( test| check| build)$'],
}

const BASE_SETUP = {
  pnpm: 'pnpm install --frozen-lockfile --offline',
  npm: 'npm ci --offline',
  yarn: 'yarn install --immutable',
}

const TESTS = {
  js: ['**/*.test.*', '**/*.spec.*'],
  python: ['**/test_*.py', '**/*_test.py'],
  go: ['**/*_test.go'],
  gradle: ['**/src/test/**'],
}

const UNDECIDED = {
  maps: '지도 파일 폴더 또는 파일. 대조·고르기·구조 점검이 지도 줄을 읽는 곳이다',
  entrypoints: '코드에서 진입점 이름을 JSON 글 배열로 내는 명령. 대조가 지도에 빠진 진입점을 찾는다',
  verify: '대조와 고른 시험을 한 번에 돌리는 명령. 끝 코드 0 이 검증 통과다',
  runTests: '주어진 시험 파일만 돌리는 명령 틀({files} 자리표시자). 바꾼 시험만 다시 돌릴 때 쓴다',
  budget: '등급별 한 줄의 시험 수 상한. 넘침을 대조가 잡는다',
}

function hasDependency(root, packages, names) {
  const manifests = [readJson(join(root, 'package.json')), ...packages.map((p) => p.json)]
  return manifests.some((json) => json && names.some((n) => (json.dependencies && n in json.dependencies) || (json.devDependencies && n in json.devDependencies)))
}

function draftConfig(root, ws, existing) {
  const eco = new Set(ws.ecosystems)
  const js = JS_ECOSYSTEMS.some((e) => eco.has(e))
  const draft = {}
  const notes = []
  if (eco.has('turbo')) draft.select = 'turbo run test --affected'
  else if (eco.has('nx')) draft.select = 'nx affected -t test'
  else if (eco.has('pnpm')) draft.select = 'pnpm --filter "...[origin/main]" test'
  if (js) draft.selectRange = 'node .verification-setup/bin/pick-range.mjs --base {base} --head {head}'
  const fullRun = []
  for (const id of ['pnpm', 'npm', 'yarn', 'turbo', 'nx']) if (eco.has(id)) fullRun.push(...FULL_RUN[id])
  if (js && hasDependency(root, ws.packages, ['vitest', 'jest'])) fullRun.push(...FULL_RUN.jsRunner)
  for (const id of ['python', 'go', 'gradle']) if (eco.has(id)) fullRun.push(...FULL_RUN[id])
  if (fullRun.length > 0) draft.fullRun = [...new Set(fullRun)]
  const tests = []
  if (js) tests.push(...TESTS.js)
  if (eco.has('python')) tests.push(...TESTS.python)
  if (eco.has('go')) tests.push(...TESTS.go)
  if (eco.has('gradle')) tests.push(...TESTS.gradle)
  if (tests.length > 0) draft.tests = tests
  const installer = ['pnpm', 'yarn', 'npm'].find((id) => eco.has(id))
  if (installer) draft.baseSetup = BASE_SETUP[installer]
  const maps = typeof existing.maps === 'string' ? existing.maps : null
  draft.guarded = ['.verification-setup.json', '.verification-setup/', ...(maps ? [maps] : [])]
  if (!draft.select) notes.push('select')
  if (!draft.selectRange) notes.push('selectRange')
  return { draft, missingDerived: notes }
}

function mergeConfig(existing, draft) {
  const added = []
  const merged = { ...existing }
  for (const [key, value] of Object.entries(draft)) {
    if (key in existing) continue
    merged[key] = value
    added.push(key)
  }
  return { merged, added }
}

function pluginDirs() {
  const scripts = import.meta.dirname
  return { scripts, plugin: dirname(scripts) }
}

function pluginVersion(pluginDir) {
  const json = readJson(join(pluginDir, '.claude-plugin', 'plugin.json'))
  return json && typeof json.version === 'string' ? json.version : null
}

function planCopy(root, srcDir, version, update) {
  const dest = join(root, BIN_DIR)
  if (resolve(srcDir) === resolve(dest)) return { sameDir: true, items: [], dest }
  const names = readdirSync(srcDir).filter((n) => n.endsWith('.mjs')).sort()
  const items = []
  for (const name of names) {
    const target = join(dest, name)
    const source = join(srcDir, name)
    if (!existsSync(target)) items.push({ name, action: 'copy' })
    else if (readFileSync(target).equals(readFileSync(source))) items.push({ name, action: 'same' })
    else items.push({ name, action: update ? 'overwrite' : 'differs' })
  }
  if (version !== null) {
    const target = join(dest, 'VERSION')
    const current = readText(target)
    if (current === null) items.push({ name: 'VERSION', action: 'copy', content: version + '\n' })
    else if (current.trim() === version) items.push({ name: 'VERSION', action: 'same' })
    else items.push({ name: 'VERSION', action: update ? 'overwrite' : 'differs', content: version + '\n', from: current.trim() })
  }
  return { sameDir: false, items, dest, srcDir }
}

function applyCopy(plan) {
  mkdirSync(plan.dest, { recursive: true })
  for (const item of plan.items) {
    if (item.action !== 'copy' && item.action !== 'overwrite') continue
    const target = join(plan.dest, item.name)
    if (item.content !== undefined) writeFileSync(target, item.content)
    else copyFileSync(join(plan.srcDir, item.name), target)
  }
}

function copyLines(plan) {
  if (plan.sameDir) return ['복사본에서 돌렸다 — 복사는 건너뛴다']
  const label = { copy: '복사', overwrite: '덮어씀', same: '그대로', differs: '다르다 — 건너뜀(--update 로 덮는다)' }
  return plan.items.map((i) => '  ' + BIN_DIR + '/' + i.name + ' — ' + label[i.action] + (i.from ? ' (' + i.from + ' → ' + i.content.trim() + ')' : ''))
}

function detectHookManager(root) {
  const configured = run('git', ['config', '--get', 'core.hooksPath'], { cwd: root })
  const hooksPath = configured.status === 0 ? configured.stdout.trim() : ''
  if (hooksPath !== '') return { id: 'hooksPath', hooksPath }
  if (isDir(join(root, '.husky'))) return { id: 'husky' }
  for (const name of ['lefthook.yml', 'lefthook.yaml', '.lefthook.yml', '.lefthook.yaml']) if (existsSync(join(root, name))) return { id: 'lefthook', file: name }
  if (existsSync(join(root, '.pre-commit-config.yaml'))) return { id: 'pre-commit' }
  return null
}

function managerLines(manager) {
  const line = 'node .verification-setup/bin/commit-check.mjs "$1"'
  if (manager.id === 'hooksPath') return ['core.hooksPath(' + manager.hooksPath + ') 가 설정돼 있어 쓰지 않는다. 그 폴더의 commit-msg 훅에 넣을 줄:', '  ' + line]
  if (manager.id === 'husky') return ['.husky/ 가 있어 쓰지 않는다. .husky/commit-msg 에 넣을 줄:', '  ' + line]
  if (manager.id === 'lefthook') return [manager.file + ' 가 있어 쓰지 않는다. 넣을 항목:', '  commit-msg:', '    commands:', '      commit-check:', '        run: node .verification-setup/bin/commit-check.mjs {1}']
  return ['.pre-commit-config.yaml 이 있어 쓰지 않는다. 넣을 항목:', '  - repo: local', '    hooks:', '      - id: commit-check', '        name: commit-check', '        entry: node .verification-setup/bin/commit-check.mjs', '        language: system', '        stages: [commit-msg]']
}

function planHook(root, hasCheck) {
  if (!hasCheck) return { kind: 'no-check', lines: ['commit-check.mjs 가 복사본에 없어 훅을 걸지 않는다. 생긴 뒤 --write 를 다시 돌리면 건다'] }
  const manager = detectHookManager(root)
  if (manager) return { kind: 'manager', lines: managerLines(manager) }
  const gitPath = run('git', ['rev-parse', '--git-path', 'hooks'], { cwd: root })
  if (gitPath.error || gitPath.status !== 0) return { kind: 'no-git', lines: ['git 저장소가 아니라 훅을 걸지 않는다'] }
  const hooksDir = resolve(root, gitPath.stdout.trim())
  const file = join(hooksDir, 'commit-msg')
  if (existsSync(file)) {
    const text = readText(file) ?? ''
    if (text.includes('commit-check.mjs')) return { kind: 'present', file, lines: ['commit-msg 훅에 이미 걸려 있다 — 그대로'] }
    return { kind: 'existing', file, lines: ['commit-msg 훅이 이미 있어 덮지 않는다. 넣을 줄:', '  ' + HOOK_LINE] }
  }
  return { kind: 'write', file, lines: ['commit-msg 훅을 쓴다: ' + file] }
}

function applyHook(plan) {
  if (plan.kind !== 'write') return
  mkdirSync(dirname(plan.file), { recursive: true })
  writeFileSync(plan.file, '#!/bin/sh\n' + HOOK_LINE + '\n')
  chmodSync(plan.file, 0o755)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!isDir(opts.repo)) fail('저장소 폴더가 아니다: ' + opts.repo)
  const root = gitRoot(opts.repo) ?? opts.repo
  const { scripts, plugin } = pluginDirs()
  const version = pluginVersion(plugin)
  const writing = opts.write || opts.update
  const out = []
  out.push('verification-setup init — ' + (writing ? (opts.update && !opts.write ? '장치 복사 갱신' : '쓴다') : '미리 보기(아무것도 쓰지 않는다. 쓰려면 --write)'))
  out.push('저장소: ' + root)
  const ws = detectWorkspace(root)
  out.push('생태계: ' + (ws.ecosystems.length > 0 ? ws.ecosystems.join(', ') : '알아보지 못했다'))
  out.push('패키지(' + ws.packages.length + '): ' + (ws.packages.length > 0 ? ws.packages.map((p) => p.folder + ' (' + p.dir + ')').join(', ') : '없다'))

  let configAdded = []
  let existingConfig = {}
  let missingDerived = []
  if (!opts.update || opts.write) {
    const loaded = loadConfig(root)
    if (loaded.invalid) fail(CONFIG_NAME + ' 를 읽지 못해 칸을 더하지 못한다: ' + loaded.invalid)
    existingConfig = loaded.config ?? {}
    const { draft, missingDerived: md } = draftConfig(root, ws, existingConfig)
    missingDerived = md
    const { merged, added } = mergeConfig(existingConfig, draft)
    configAdded = added
    const filePath = join(root, CONFIG_NAME)
    out.push('')
    if (loaded.missing) out.push('[프로젝트 파일] ' + CONFIG_NAME + ' ' + (opts.write ? '만들었다' : '만든다') + ':')
    else if (added.length > 0) out.push('[프로젝트 파일] ' + CONFIG_NAME + ' 에 없는 칸만 ' + (opts.write ? '더했다' : '더한다') + ': ' + added.join(', '))
    else out.push('[프로젝트 파일] ' + CONFIG_NAME + ' — 더할 칸이 없다, 그대로')
    if (loaded.missing || added.length > 0) {
      const shown = loaded.missing ? merged : Object.fromEntries(added.map((k) => [k, merged[k]]))
      out.push(...JSON.stringify(shown, null, 2).split('\n').map((l) => '  ' + l))
      if (opts.write) writeFileSync(filePath, JSON.stringify(merged, null, 2) + '\n')
    }
  }

  const copyPlan = planCopy(root, scripts, version, opts.update)
  out.push('')
  out.push('[장치 복사] 플러그인 scripts/*.mjs → ' + BIN_DIR + '/' + (version ? ' (판 ' + version + ')' : ' (플러그인 판을 못 찾아 VERSION 은 쓰지 않는다)'))
  out.push(...copyLines(copyPlan))
  if (writing && !copyPlan.sameDir) applyCopy(copyPlan)

  if (!opts.update || opts.write) {
    const srcHas = existsSync(join(scripts, 'commit-check.mjs'))
    const binHas = existsSync(join(root, BIN_DIR, 'commit-check.mjs'))
    const hookPlan = planHook(root, srcHas || binHas)
    out.push('')
    out.push('[git 훅]')
    out.push(...hookPlan.lines.map((l) => '  ' + l))
    if (opts.write) applyHook(hookPlan)
  }

  if (!opts.update || opts.write) {
    const stillOpen = [...Object.keys(UNDECIDED), ...missingDerived].filter((k) => !(k in existingConfig))
    out.push('')
    out.push('아직 정할 것 (추측하지 않고 채우지 않았다):')
    const SELECT_NOTE = {
      select: '바뀐 것에 이어진 시험만 고르는 명령. 이 프로젝트의 빌드 도구에서 알 수 없다',
      selectRange: '두 리비전 사이에 고르는 명령 틀({base}·{head}). 이 생태계는 pick-range.mjs 가 지원하지 않는다',
    }
    if (stillOpen.length === 0) out.push('  (없다)')
    for (const key of stillOpen) out.push('  - ' + key + ' — ' + (UNDECIDED[key] ?? SELECT_NOTE[key]))
  }

  out.push('')
  out.push('다음 할 일:')
  out.push('  1. 위 "아직 정할 것" 을 프로젝트 파일에 채운다')
  out.push('  2. 지도를 만든다 (스킬의 "처음 깔 때": 진입점 뽑기 → 등급과 지도 → 아픈 곳부터 쓰기)')
  out.push('  3. node ' + BIN_DIR + '/overflow.mjs --commits 50 으로 고르기 넘침을 잰다')
  process.stdout.write(out.join('\n') + '\n')
}

main()
