'use strict'
// 프로젝트가 저장소 루트 .common-intent.json 에 고른 공통 운영 결정 파일의 규칙 제목을
// 세션 시작·압축 뒤에 넣는다. 설정 파일이 없는 저장소에는 아무것도 넣지 않는다.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const CONFIG_FILE = '.common-intent.json'
const PLUGIN_ROOT = path.resolve(__dirname, '..')
const INTENT_DIR = path.join(PLUGIN_ROOT, 'intent')
// Claude Code 한 hook 출력 한도 10,000자 아래. Codex 는 hooks/codex.json 의 additionalContextLimit.
const MAX_CHARS = 9800
const CONFIG_KEYS = ['schema_version', 'files', 'project_intent']
const FILE_NAME = /^[a-z][a-z0-9-]*$/
const ENTRY_HEADING = /^## ([A-Z]+)(\d+) · (.+)$/
const PROJECT_HEADING = /^## ([A-Z]+\d+) · /
const DESCRIPTION_LINE = /^설명:\s*(.+)$/
const RULE_LINE = /^- 규칙:\s*\S/
const REPLACES_LINE = /^- 공통 대신:\s*(.+)$/
const PHASE_TITLE = /^([^:]+):\s*(.+)$/
const REPLACED_ID = /^[A-Z]+\d+$/
const MAX_STRAY = 20

class ConfigError extends Error {}

function pluginVersion() {
  return JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, '.claude-plugin/plugin.json'), 'utf8')).version
}

function repoRoot(start) {
  try {
    return execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: start, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return null
  }
}

function insideRepo(root, rel, label) {
  if (typeof rel !== 'string' || rel === '' || path.isAbsolute(rel)) throw new ConfigError(label + ' 는 저장소 안 상대 경로여야 한다')
  const realRoot = fs.realpathSync(root)
  const abs = path.resolve(realRoot, rel)
  const real = fs.existsSync(abs) ? fs.realpathSync(abs) : abs
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new ConfigError(label + ' 가 저장소 밖을 가리킨다')
  if (!fs.existsSync(real) || !fs.statSync(real).isDirectory()) throw new ConfigError(label + ' 폴더가 없다')
  return real
}

function loadConfig(root) {
  const file = path.join(root, CONFIG_FILE)
  if (!fs.existsSync(file)) return null
  let config
  try {
    config = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    throw new ConfigError(CONFIG_FILE + ' 를 JSON 으로 읽지 못했다')
  }
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new ConfigError(CONFIG_FILE + ' 는 객체여야 한다')
  const extra = Object.keys(config).filter((key) => !CONFIG_KEYS.includes(key))
  if (extra.length > 0) throw new ConfigError(CONFIG_FILE + ' 에 모르는 키가 ' + extra.length + '개 있다 — 쓸 수 있는 키: ' + CONFIG_KEYS.join(', '))
  if (config.schema_version !== 1) throw new ConfigError('schema_version 은 1 이어야 한다')
  if (!Array.isArray(config.files) || config.files.length === 0) throw new ConfigError('files 에 쓸 공통 파일 이름을 하나 이상 적는다(쓰지 않으면 설정 파일을 지운다)')
  const seen = new Set()
  for (const [index, name] of config.files.entries()) {
    if (typeof name !== 'string' || !FILE_NAME.test(name)) throw new ConfigError('files 의 ' + (index + 1) + '번째 이름은 영어 소문자·숫자·하이픈만 쓴다')
    if (seen.has(name)) throw new ConfigError('files 에 같은 이름이 두 번 있다: ' + name)
    seen.add(name)
  }
  const projectIntent = config.project_intent === undefined ? null : insideRepo(root, config.project_intent, 'project_intent')
  return { files: config.files, projectIntent }
}

function parseFile(text, name) {
  const entries = []
  const errors = []
  let description = null
  let current = null
  text.split('\n').forEach((line, index) => {
    const where = name + '.md:' + (index + 1)
    if (entries.length === 0) {
      const described = DESCRIPTION_LINE.exec(line)
      if (described) {
        description = described[1].trim()
        return
      }
    }
    const heading = ENTRY_HEADING.exec(line)
    if (heading) {
      current = { id: heading[1] + heading[2], prefix: heading[1], title: heading[3].trim(), where, rule: false }
      entries.push(current)
      return
    }
    if (line.startsWith('## ')) {
      errors.push(where + ' 항목 제목은 "## <번호> · <제목>" 이어야 한다')
      current = null
      return
    }
    if (current && RULE_LINE.test(line)) current.rule = true
  })
  for (const entry of entries) if (!entry.rule) errors.push(entry.where + ' ' + entry.id + ' 에 "- 규칙:" 줄이 없다')
  if (entries.length > 0 && description === null) errors.push(name + '.md:1 첫 항목 앞에 "설명: <무엇> — <언제 읽나>" 줄이 없다')
  const prefixes = [...new Set(entries.map((entry) => entry.prefix))]
  if (prefixes.length > 1) errors.push(name + '.md 번호 접두어가 하나가 아니다: ' + prefixes.join(', '))
  return { name, description, entries, errors, prefix: prefixes[0] ?? null }
}

function availableFiles(intentDir) {
  if (!fs.existsSync(intentDir)) return []
  return fs.readdirSync(intentDir).filter((file) => file.endsWith('.md') && file !== 'README.md').map((file) => file.slice(0, -3)).sort()
}

// 플러그인의 공통 파일 전체 검사 — 형식, 파일마다 접두어 하나, 접두어·번호가 파일 사이에 겹치지 않음.
function checkIntentDir(intentDir = INTENT_DIR) {
  const errors = []
  const owners = new Map()
  const ids = new Map()
  for (const name of availableFiles(intentDir)) {
    const parsed = parseFile(fs.readFileSync(path.join(intentDir, name + '.md'), 'utf8'), name)
    errors.push(...parsed.errors)
    if (parsed.prefix) {
      if (owners.has(parsed.prefix)) errors.push(name + '.md 접두어 ' + parsed.prefix + ' 를 ' + owners.get(parsed.prefix) + '.md 도 쓴다')
      else owners.set(parsed.prefix, name)
    }
    for (const entry of parsed.entries) {
      if (ids.has(entry.id)) errors.push(entry.where + ' 번호 ' + entry.id + ' 가 ' + ids.get(entry.id) + ' 와 겹친다')
      else ids.set(entry.id, entry.where)
    }
  }
  return errors
}

function loadShared(intentDir, files) {
  const available = availableFiles(intentDir)
  const unknown = files.filter((name) => !available.includes(name))
  if (unknown.length > 0) throw new ConfigError('없는 공통 파일: ' + unknown.join(', ') + ' — 있는 파일: ' + (available.join(', ') || '없음'))
  return files.map((name) => {
    const parsed = parseFile(fs.readFileSync(path.join(intentDir, name + '.md'), 'utf8'), name)
    if (parsed.errors.length > 0) throw new ConfigError('공통 파일 형식 오류 ' + parsed.errors.length + '건: ' + parsed.errors[0])
    return parsed
  })
}

// 프로젝트 운영 결정 항목 안 "- 공통 대신: GIT3, CODE2" 줄 → 공통 번호 → 프로젝트 번호
function loadReplacements(dir) {
  const replaced = new Map()
  if (!dir) return replaced
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith('.md')).sort()) {
    let current = null
    for (const line of fs.readFileSync(path.join(dir, file), 'utf8').split('\n')) {
      const heading = PROJECT_HEADING.exec(line)
      if (heading) {
        current = heading[1]
        continue
      }
      if (line.startsWith('## ')) {
        current = null
        continue
      }
      const replaces = current ? REPLACES_LINE.exec(line) : null
      if (replaces) for (const id of replaces[1].split(/[\s,·]+/).filter((token) => REPLACED_ID.test(token))) replaced.set(id, current)
    }
  }
  return replaced
}

function areaLine(area, replaced) {
  const groups = []
  for (const entry of area.entries) {
    const mark = replaced.has(entry.id) ? '(대신: ' + replaced.get(entry.id) + ')' : ''
    const phase = PHASE_TITLE.exec(entry.title)
    const item = entry.id + ' ' + (phase ? phase[2].trim() : entry.title) + mark
    const key = phase ? phase[1].trim() : null
    const found = key === null ? null : groups.find((group) => group.phase === key)
    if (found) found.items.push(item)
    else groups.push({ phase: key, items: [item] })
  }
  if (groups.length === 0) return '- ' + area.name + ': 항목 없음'
  return '- ' + area.name + ' · ' + groups.map((group) => group.phase === null ? group.items.join(' · ') : group.phase + ': ' + group.items.join(' · ')).join(' ‖ ')
}

function render({ cwd = process.cwd(), intentDir = INTENT_DIR } = {}) {
  const root = repoRoot(cwd)
  if (!root) return null
  try {
    const config = loadConfig(root)
    if (!config) return null
    const areas = loadShared(intentDir, config.files)
    const replaced = loadReplacements(config.projectIntent)
    const known = new Set(areas.flatMap((area) => area.entries.map((entry) => entry.id)))
    const lines = ['## 공통 운영 결정 — common-intent ' + pluginVersion(), intentDir + '/ (고른 파일: ' + config.files.join(', ') + ')']
    for (const area of areas) lines.push(areaLine(area, replaced))
    const stray = [...replaced.keys()].filter((id) => !known.has(id))
    if (stray.length > 0) lines.push('COMMON_INTENT_WARN: 프로젝트가 "공통 대신" 으로 적었지만 고른 파일에 없는 번호: ' + stray.slice(0, MAX_STRAY).join(', ') + (stray.length > MAX_STRAY ? ' 외 ' + (stray.length - MAX_STRAY) + '개' : ''))
    if (replaced.size > 0) lines.push('(대신: <번호>) 가 붙은 공통 규칙은 그 프로젝트 운영 결정을 따른다.')
    lines.push('본문은 해당 작업 전에 그 파일을 열어 읽는다.')
    const text = lines.join('\n')
    if (text.length <= MAX_CHARS) return text
    return Array.from(text).slice(0, MAX_CHARS - 40).join('') + '\n잘림: 나머지는 위 폴더의 파일을 직접 연다'
  } catch (error) {
    const reason = error instanceof ConfigError ? error.message : '설정을 읽다 오류가 났다(' + (typeof error.code === 'string' && /^[A-Z_]+$/.test(error.code) ? error.code : 'unknown') + ')'
    return 'COMMON_INTENT_FAILED: ' + reason + ' — ' + path.join(root, CONFIG_FILE) + ' 를 고친다'
  }
}

function readInput(stdin) {
  try {
    const raw = stdin ?? (process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8'))
    const input = raw.trim() ? JSON.parse(raw) : {}
    return input && typeof input === 'object' ? input : {}
  } catch {
    return {}
  }
}

const USAGE = 'usage: common-intent <session-start|render|check> [--host claude|codex] [--cwd <dir>]\n'

function runCli(argv = process.argv.slice(2), { stdin = null } = {}) {
  const command = argv[0]
  const at = argv.indexOf('--cwd')
  const cwdArg = at >= 0 ? argv[at + 1] : null
  if (command === 'session-start') {
    const input = readInput(stdin)
    const cwd = cwdArg || (typeof input.cwd === 'string' && input.cwd ? input.cwd : process.cwd())
    const text = render({ cwd })
    return { stdout: text ? JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }) + '\n' : '', code: 0 }
  }
  if (command === 'render') return { stdout: (render({ cwd: cwdArg || process.cwd() }) ?? '(설정 파일 없음 — 넣을 것 없음)') + '\n', code: 0 }
  if (command === 'check') {
    const errors = checkIntentDir()
    return { stdout: errors.length === 0 ? 'common-intent: 공통 파일 ' + availableFiles(INTENT_DIR).length + '개 형식 이상 없음\n' : errors.map((error) => 'common-intent: ' + error).join('\n') + '\n', code: errors.length === 0 ? 0 : 1 }
  }
  return { stdout: USAGE, code: 2 }
}

if (require.main === module) {
  const { stdout, code } = runCli()
  process.stdout.write(stdout)
  process.exitCode = code
}

module.exports = { CONFIG_FILE, INTENT_DIR, MAX_CHARS, loadConfig, parseFile, checkIntentDir, loadReplacements, render, runCli }
