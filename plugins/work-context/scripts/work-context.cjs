#!/usr/bin/env node
'use strict'
/*
 * work-context — inject the active plan folder (inject.md, the status head and plan.md's 지금 line)
 * plus the intent and memory indexes at session start, re-inject only what changed after a plan-file
 * edit, and pass on the check session's findings once each, at a turn or after a tool call.
 *
 * Plan folder: <plans.directory>/<slug>/{status.md,inject.md}. Opt-in config
 * `.work-context.json` at the checkout root. Git queries, path confinement,
 * intent parsing and memory index resolution below are local copies of the
 * project-context implementations (never require() across plugins).
 */
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')

const CONFIG_FILE = '.work-context.json'
const ACTIVE_POINTER_FILE = 'work-context-active'
const STATUS_FILE = 'status.md'
const INJECT_FILE = 'inject.md'
// Host ceilings for one additionalContext string (2026-11-30):
//  - Claude Code: 10,000 characters, no setting; more is written to a file and only a
//    2,000-character preview reaches the model (code.claude.com/docs/en/hooks).
//  - Codex: additionalContextLimit, an approximate token threshold (default 2,500),
//    raised in hooks/codex.json (developers.openai.com/codex/hooks).
//  - Muse: 16,000 bytes of hook stdout including JSON escaping (hooks/muse-hook.cjs);
//    not confirmed against the Muse binary.
// So the full text stays under the Claude figure; Muse passes its own byte budget.
const MAX_FULL_CHARS = 9000
const HARD_FULL_CHARS = 9800
const RECORD_VERSION = 3
const MAX_BROKEN_PLANS = 8
const DIRECTIVE_LINE_LIMIT = 150
const DIRECTIVE_SECTION_LIMIT = 1500
const HEAD_FIELD_LIMIT = 150
const PLAN_ROW_LIMIT = 300
const WARN_NAME_COUNT = 3
const PLAN_FILE = 'plan.md'
const CHECKLIST_REL = 'skills/work-context/assets/checklist.md'
const CUT_NOTE_RESERVE = 100
const CHECKLIST_FILE = path.resolve(__dirname, '..', CHECKLIST_REL)

// The checklist is one file (assets/checklist.md). The hook shows it only right after a checkpoint
// command; the session-start text has no checklist column. A missing or empty file is reported in the
// text, never silently blank.
function checklistText() {
  try {
    const text = fs.readFileSync(CHECKLIST_FILE, 'utf8').trim()
    if (text) return text
    return `점검 질문 파일이 비어 있다: ${CHECKLIST_REL} — 점검 질문 없이 진행하지 말고 스킬 5절을 연다`
  } catch (error) {
    return `점검 질문 파일을 읽지 못했다: ${CHECKLIST_REL} (${error.code || error.message}) — 점검 질문 없이 진행하지 말고 스킬 5절을 연다`
  }
}

// Two head shapes. The new head is four lines and leaves progress to plan.md (its 지금 line and task
// table); the old head is six lines and carries the stage itself. Folders in either shape keep working.
const STATUS_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '지금 단계', '다음 한 가지', '브랜치', '상태'])
const NEW_STATUS_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '상태', '브랜치'])
const OLD_ONLY_FIELDS = Object.freeze(['지금 단계', '다음 한 가지'])
const NOW_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '지금 단계', '다음 한 가지'])
const NEW_NOW_FIELDS = Object.freeze(['작업 id', '맡은 쪽'])
const CHECK_FIELD = '점검'
const PLAN_LINK_FIELD = '계획'
const DEFAULT_CHECKPOINT_COMMANDS = Object.freeze(['git push', 'gh pr create', 'gh pr merge', 'orca orchestration worker-start'])
const STATUS_VALUES = Object.freeze(['진행', '멈춤', '끝남'])
const STATUS_DONE = '끝남'
const INJECT_SECTIONS = Object.freeze(['목표', '지시', '읽을 곳'])
// Optional inject.md column: what the result must and must not look like, in the user's words. Only the user
// changes it. It goes out with the full text, after a plan-file edit and after a checkpoint command, and a
// worker brief launched without it is denied (hosts that cannot deny get a warning after the launch).
const DIRECTION_SECTION = '방향'
const DIRECTION_LINE_LIMIT = 300
const DIRECTION_SECTION_LIMIT = 1200
const DEFAULT_DISPATCH_COMMANDS = Object.freeze(['orca orchestration worker-start'])
const DIRECTION_EXEMPT = /방향\s*:\s*해당\s*없음/
const BRIEF_FILE_LIMIT = 512 * 1024

// --- git (copied from project-context) -------------------------------------
const GIT_LOCATION_ENV = ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS', 'GIT_CEILING_DIRECTORIES']
function gitQuery(cwd, args, { git = execFileSync, env = process.env } = {}) {
  const clean = { ...env }
  for (const key of Object.keys(clean)) if (GIT_LOCATION_ENV.includes(key) || /^GIT_CONFIG_(KEY|VALUE)_/.test(key)) delete clean[key]
  return git('git', args, { cwd, env: clean, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}
function checkoutRoot(repoRoot = process.cwd(), options = {}) {
  return fs.realpathSync(gitQuery(fs.realpathSync(path.resolve(repoRoot)), ['rev-parse', '--show-toplevel'], options))
}
function currentBranch(root, options = {}) {
  try {
    return gitQuery(root, ['rev-parse', '--abbrev-ref', 'HEAD'], options)
  } catch {
    // Unborn HEAD (no commits yet): rev-parse fails, symbolic-ref still names the branch.
    return gitQuery(root, ['symbolic-ref', '--short', 'HEAD'], options)
  }
}
function absoluteGitDir(root, options = {}) {
  try {
    return fs.realpathSync(gitQuery(root, ['rev-parse', '--absolute-git-dir'], options))
  } catch {
    const dir = gitQuery(root, ['rev-parse', '--git-dir'], options)
    return fs.realpathSync(path.isAbsolute(dir) ? dir : path.resolve(root, dir))
  }
}

// --- paths (copied from project-context) ------------------------------------
function relative(value, field) {
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes('\0') || path.posix.isAbsolute(value) || value.split('/').some(x => x === '..' || x === '.' || x === '') || /^[A-Za-z]:/.test(value)) throw new Error(`${field} must be a repository-relative path without traversal`)
  return value
}
function confined(root, rel, field) {
  relative(rel, field)
  const target = path.resolve(root, rel)
  let probe = target
  while (!fs.existsSync(probe)) {
    // dangling links must not disappear into the nearest existing parent
    try { if (fs.lstatSync(probe).isSymbolicLink()) throw new Error(`${field} is a dangling symlink`) } catch (error) { if (error.code !== 'ENOENT') throw error }
    probe = path.dirname(probe)
  }
  const real = fs.realpathSync(probe)
  const suffix = path.relative(fs.realpathSync(root), real)
  if (suffix === '..' || suffix.startsWith(`..${path.sep}`) || path.isAbsolute(suffix)) throw new Error(`${field} escapes repository`)
  return target
}
function keys(object, allowed, field) {
  if (!object || typeof object !== 'object' || Array.isArray(object)) throw new Error(`${field} must be an object`)
  for (const key of Object.keys(object)) if (!allowed.includes(key)) throw new Error(`${field}: unknown key ${key}`)
}

// --- config -----------------------------------------------------------------
function loadWorkContextConfig({ repoRoot = process.cwd(), ...options } = {}) {
  let root
  try {
    root = checkoutRoot(repoRoot, options)
  } catch (error) {
    if (fs.existsSync(path.join(path.resolve(repoRoot), CONFIG_FILE))) throw new Error(`WORK_CONTEXT_CONFIG_FAILED: Git checkout required; ${error.message}`)
    return { enabled: false, repoRoot: path.resolve(repoRoot), configPath: null, plans: false, memory: false, intent: false }
  }
  const configPath = path.join(root, CONFIG_FILE)
  try {
    fs.lstatSync(configPath)
  } catch (error) {
    if (error.code === 'ENOENT') return { enabled: false, repoRoot: root, configPath, plans: false, memory: false, intent: false }
    throw error
  }
  confined(root, CONFIG_FILE, 'config')
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'))
  keys(config, ['schema_version', 'plans', 'memory', 'intent', 'checkpoints', 'dispatch'], 'config')
  if (config.schema_version !== 1) throw new Error('config.schema_version must equal 1')
  if (!config.plans || typeof config.plans !== 'object' || Array.isArray(config.plans)) throw new Error('config.plans must be an object with directory')
  keys(config.plans, ['directory'], 'plans')
  relative(config.plans.directory, 'plans.directory')
  for (const name of ['memory', 'intent']) {
    if (config[name] === undefined || config[name] === false) { config[name] = false; continue }
    if (name === 'memory') {
      keys(config.memory, ['directory', 'index', 'subindexes'], 'memory')
      relative(config.memory.directory, 'memory.directory')
      relative(config.memory.index, 'memory.index')
      if (config.memory.subindexes !== undefined) relative(config.memory.subindexes, 'memory.subindexes')
    } else {
      keys(config.intent, ['directory'], 'intent')
      relative(config.intent.directory, 'intent.directory')
    }
  }
  let checkpointCommands = [...DEFAULT_CHECKPOINT_COMMANDS]
  if (config.checkpoints !== undefined) {
    keys(config.checkpoints, ['commands'], 'checkpoints')
    const list = config.checkpoints.commands
    if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !x.trim())) throw new Error('checkpoints.commands must be an array of non-empty strings')
    checkpointCommands = list.map((x) => x.trim())
  }
  let dispatchCommands = [...DEFAULT_DISPATCH_COMMANDS]
  if (config.dispatch !== undefined) {
    keys(config.dispatch, ['commands'], 'dispatch')
    const list = config.dispatch.commands
    if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !x.trim())) throw new Error('dispatch.commands must be an array of non-empty strings')
    dispatchCommands = list.map((x) => x.trim())
  }
  return { enabled: true, repoRoot: root, configPath, plans: config.plans, memory: config.memory, intent: config.intent, checkpointCommands, dispatchCommands }
}

// --- plan files ---------------------------------------------------------------
function parseStatusHead(text, fileRel) {
  const lines = text.split('\n')
  const head = {}
  const headLines = []
  const errors = []
  const warnings = []
  if (!lines[0] || !lines[0].startsWith('# ')) errors.push(`${fileRel}: 첫 줄이 '# ...' 제목이 아니다`)
  // The head belongs on line 3, after the title and one blank line. A head pushed down by an extra
  // blank line or a section above it is still read (by its first field) and reported, never lost.
  const found = lines.findIndex((line, i) => i > 0 && line.startsWith(`${STATUS_FIELDS[0]}:`))
  const start = found > 0 ? found : 2
  if (start !== 2) warnings.push(`${fileRel}: 머리가 ${start + 1}번째 줄에서 시작한다 — 제목 바로 다음 빈 줄 하나 뒤(3번째 줄)에 머리를 둔다`)
  else if (lines.length < 2 || lines[1].trim() !== '') errors.push(`${fileRel}: 제목 바로 다음 줄이 빈 줄이 아니다`)
  // A head that names 지금 단계 or 다음 한 가지 is the old six-line head, read line by line in order.
  const old = lines.slice(start, start + STATUS_FIELDS.length).some((line) => OLD_ONLY_FIELDS.some((field) => line.startsWith(`${field}:`)))
  const take = (field, line) => {
    headLines.push(line)
    const value = line.slice(field.length + 1).trim()
    if (!value) { errors.push(`${fileRel}: '${field}:' 값이 비었다`); return }
    head[field] = value
  }
  let headLength
  if (old) {
    STATUS_FIELDS.forEach((field, i) => {
      const line = lines[start + i]
      if (line === undefined) { errors.push(`${fileRel}: '${field}:' 줄이 없다`); return }
      if (!line.startsWith(`${field}:`)) { errors.push(`${fileRel}: ${start + i + 1}번째 줄이 '${field}:'로 시작하지 않는다`); return }
      take(field, line)
    })
    headLength = STATUS_FIELDS.length
  } else {
    // The new head: its four fields, in any order.
    const seen = new Set()
    for (let i = start; i < start + NEW_STATUS_FIELDS.length && lines[i] !== undefined; i++) {
      const field = NEW_STATUS_FIELDS.find((name) => lines[i].startsWith(`${name}:`))
      if (!field || seen.has(field)) break
      seen.add(field)
      take(field, lines[i])
    }
    for (const field of NEW_STATUS_FIELDS) if (!seen.has(field)) errors.push(`${fileRel}: '${field}:' 줄이 없다`)
    headLength = seen.size
  }
  if (head['상태'] && !STATUS_VALUES.includes(head['상태'])) errors.push(`${fileRel}: '상태:' 값이 '진행|멈춤|끝남'이 아니다`)
  // Optional line after the head: the latest check answer, rewritten in place.
  const checkLine = lines[start + headLength]
  if (checkLine !== undefined && checkLine.startsWith(`${CHECK_FIELD}:`)) {
    const value = checkLine.slice(CHECK_FIELD.length + 1).trim()
    // An optional line must never hide the plan folder: an empty one is only reported.
    if (!value) warnings.push(`${fileRel}: '${CHECK_FIELD}:' 줄이 비었다 — 줄을 지우거나 답 한 줄을 적는다`)
    else { headLines.push(checkLine); head[CHECK_FIELD] = value }
  }
  return { head, headLines, errors, warnings, format: old ? 'old' : 'new', body: statusBody(lines, start + headLength) }
}

// status.md is the head and nothing else. The head is its fields, then at most the optional
// 점검 and 계획 lines in either order (an empty 점검 line is still a head line). Whatever
// non-blank text follows is body: counted here, reported by the full injection only.
function statusBody(lines, after) {
  let at = after
  const seen = new Set()
  while (lines[at] !== undefined) {
    const field = [CHECK_FIELD, PLAN_LINK_FIELD].find((name) => lines[at].startsWith(`${name}:`))
    if (!field || seen.has(field)) break
    seen.add(field)
    at++
  }
  const rest = lines.slice(at).filter((line) => line.trim() !== '')
  return { lines: rest.length, headings: rest.filter((line) => /^#{1,6} /.test(line)).length, tableLines: rest.filter((line) => line.trimStart().startsWith('|')).length }
}

function parseInject(text, fileRel) {
  const lines = text.split('\n')
  const sections = {}
  const missing = []
  const problems = []
  if (!(lines[0] || '').startsWith('# 주입')) problems.push(`${fileRel}: 첫 줄이 '# 주입 — <제목>'이 아니다`)
  const at = {}
  lines.forEach((line, i) => {
    const trimmed = line.trim()
    for (const name of [...INJECT_SECTIONS, DIRECTION_SECTION]) {
      if (trimmed === `## ${name}` && at[name] === undefined) at[name] = i
    }
  })
  for (const name of INJECT_SECTIONS) if (at[name] === undefined) missing.push(name)
  const ordered = INJECT_SECTIONS.filter((name) => at[name] !== undefined)
  for (let i = 1; i < ordered.length; i++) {
    if (at[ordered[i]] < at[ordered[i - 1]]) { problems.push(`${fileRel}: '## 목표/지시/읽을 곳' 순서가 바뀌었다`); break }
  }
  for (const name of [...INJECT_SECTIONS, DIRECTION_SECTION]) {
    if (at[name] === undefined) continue
    let end = lines.length
    for (let i = at[name] + 1; i < lines.length; i++) {
      if (lines[i].startsWith('## ')) { end = i; break }
    }
    const body = lines.slice(at[name] + 1, end)
    while (body.length > 0 && body[0].trim() === '') body.shift()
    while (body.length > 0 && body[body.length - 1].trim() === '') body.pop()
    sections[name] = body.join('\n')
  }
  return { sections, missing, problems }
}

// --- intent (copied from project-context) --------------------------------------
const ENTRY_HEADING = /^## ([A-Z]+\d+) · (.+)$/
const FIELD_LINE = /^- (규칙|갱신):\s*(.*)$/
const DESCRIPTION_LINE = /^설명:\s*(.+)$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

function parseIntentFile(text, file) {
  const entries = []
  const errors = []
  let current = null
  let description = null
  text.split('\n').forEach((line, index) => {
    const lineNo = index + 1
    const describe = entries.length === 0 ? DESCRIPTION_LINE.exec(line) : null
    if (describe) {
      description = describe[1].trim()
      return
    }
    const heading = ENTRY_HEADING.exec(line)
    if (heading) {
      current = { id: heading[1], title: heading[2], file, line: lineNo, rule: null, updated: null }
      entries.push(current)
      return
    }
    if (line.startsWith('## ')) {
      errors.push(`${file}:${lineNo} 항목 제목은 "## <ID> · <제목>" 형식이어야 한다`)
      current = null
      return
    }
    const field = current === null ? null : FIELD_LINE.exec(line)
    if (field?.[1] === '규칙') current.rule = field[2].trim()
    if (field?.[1] === '갱신') current.updated = field[2].trim()
  })
  for (const entry of entries) {
    const where = `${file}:${entry.line} ${entry.id}`
    if (!entry.rule) errors.push(`${where} 규칙 문장이 없다`)
    if (entry.updated === null || !DATE.test(entry.updated)) errors.push(`${where} 갱신일은 "- 갱신: YYYY-MM-DD" 여야 한다`)
  }
  if (entries.length > 0 && description === null) errors.push(`${file}:1 첫 항목 앞에 "설명: <무엇> — <언제 읽나>" 줄이 없다`)
  return { entries, errors, description }
}

function idLabel(ids) {
  if (ids.length === 0) return '항목 없음'
  if (ids.length === 1) return ids[0]
  const parts = ids.map((id) => /^([A-Z]+)(\d+)$/u.exec(id))
  const contiguous = parts.every((part, index) => part !== null && part[1] === parts[0][1] &&
    Number(part[2]) === Number(parts[0][2]) + index)
  return contiguous ? `${ids[0]}–${ids.at(-1)}` : ids.join(', ')
}

function loadIntentLedger({ repoRoot = process.cwd(), readFile = fs.readFileSync, listDir = fs.readdirSync, config } = {}) {
  const settings = config || loadWorkContextConfig({ repoRoot })
  if (!settings.enabled || !settings.intent) return { entries: [], errors: [], areas: [] }
  repoRoot = settings.repoRoot
  keys(settings.intent, ['directory'], 'intent')
  relative(settings.intent.directory, 'intent.directory')
  const intentDir = settings.intent.directory
  const dir = confined(repoRoot, intentDir, 'intent.directory')
  const files = listDir(dir).filter((name) => name.endsWith('.md') && name !== 'README.md').sort()
  const entries = []
  const errors = []
  const areas = []
  for (const name of files) {
    const rel = `${intentDir}/${name}`
    const parsed = parseIntentFile(readFile(confined(repoRoot, rel, 'intent file'), 'utf8'), rel)
    entries.push(...parsed.entries)
    errors.push(...parsed.errors)
    areas.push({ file: rel, description: parsed.description, ids: parsed.entries.map((entry) => entry.id), titles: parsed.entries.map((entry) => `${entry.id} ${entry.title}`) })
  }
  const byId = new Map()
  for (const entry of entries) {
    if (byId.has(entry.id)) errors.push(`${entry.file}:${entry.line} ID ${entry.id} 가 ${byId.get(entry.id).file} 와 겹친다`)
    else byId.set(entry.id, entry)
  }
  return { entries, errors, areas }
}

// --- memory -------------------------------------------------------------------
function loadMemoryIndex({ config }) {
  const root = config.repoRoot
  const indexRel = `${config.memory.directory}/${config.memory.index}`
  const indexAbs = confined(root, indexRel, 'memory.index')
  const text = fs.readFileSync(indexAbs, 'utf8')
  const listLines = []
  for (const line of text.split('\n')) {
    if (line.startsWith('## ')) listLines.push(`### ${line.slice(3)}`)
    else if (line.startsWith('- [')) listLines.push(line)
  }
  return { indexRel, indexAbs, listLines }
}

const MEMORY_LINK_TITLE = /^(- \[[^\]]*\]\([^)]*\))/u
const MEMORY_LINK = /\[[^\]]*\]\(([^)]+)\)/gu

function resolveMemoryCheck({ repoRoot = process.cwd(), config, ...options } = {}) {
  const settings = config || loadWorkContextConfig({ repoRoot, ...options })
  if (!settings.enabled || !settings.memory) throw new Error('project memory is not opted in')
  const checkout = settings.repoRoot
  const directory = confined(checkout, settings.memory.directory, 'memory.directory')
  const indexPath = confined(checkout, `${settings.memory.directory}/${settings.memory.index}`, 'memory.index')
  const resolved = { checkout, directory, indexPath, subindexDirectory: null }
  if (settings.memory.subindexes !== undefined) {
    const subindexPath = confined(checkout, `${settings.memory.directory}/${settings.memory.subindexes}`, 'memory.subindexes')
    const subindexDirectory = path.relative(directory, subindexPath).split(path.sep).join('/')
    if (!subindexDirectory || subindexDirectory.startsWith('..')) throw new Error('memory.subindexes must be a folder inside memory.directory')
    resolved.subindexDirectory = subindexDirectory
  }
  return resolved
}

function inspectMemoryIndex({ repoRoot = process.cwd(), ...options } = {}) {
  const { directory, indexPath, subindexDirectory } = resolveMemoryCheck({ repoRoot, ...options })
  const counts = new Map()
  const subindexCounts = new Map()
  const invalid = []
  const isSubindex = (name) => subindexDirectory !== null && name.startsWith(`${subindexDirectory}/`)
  const bump = (map, name) => map.set(name, (map.get(name) || 0) + 1)
  const scan = (file, fromSubindex) => {
    const base = path.relative(directory, path.dirname(file)).split(path.sep).join('/')
    for (const match of fs.readFileSync(file, 'utf8').matchAll(MEMORY_LINK)) {
      const link = match[1].split('#', 1)[0].replace(/^\.\//, '')
      const target = path.posix.join(base, link)
      if (!link || /^[a-z][a-z0-9+.-]*:/i.test(link) || !link.endsWith('.md')) continue
      if (path.resolve(directory, target) === indexPath) continue
      try {
        if (path.posix.isAbsolute(link)) throw new Error('absolute link')
        confined(directory, target, 'memory link')
      } catch { invalid.push(target); continue }
      if (isSubindex(target)) {
        if (fromSubindex) invalid.push(target)
        else bump(subindexCounts, target)
        continue
      }
      bump(counts, target)
    }
  }
  const files = []
  const subindexFiles = []
  const walk = (dir, prefix = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = `${prefix}${entry.name}`
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${rel}/`)
      else if ((entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith('.md') && path.join(directory, rel) !== indexPath) {
        try {
          confined(directory, rel, 'memory detail')
          if (!fs.statSync(path.join(directory, rel)).isFile()) throw new Error('not file')
          if (isSubindex(rel)) subindexFiles.push(rel)
          else files.push(rel)
        } catch { invalid.push(rel) }
      }
    }
  }
  scan(indexPath, false)
  walk(directory)
  files.sort()
  subindexFiles.sort()
  for (const name of subindexFiles) if (subindexCounts.has(name)) scan(path.join(directory, name), true)
  const stable = (values) => [...new Set(values)].sort()
  const dangling = stable([...invalid, ...[...counts.keys()].filter((name) => !files.includes(name)), ...[...subindexCounts.keys()].filter((name) => !subindexFiles.includes(name))])
  const unindexed = [...files.filter((name) => !counts.has(name)), ...subindexFiles.filter((name) => !subindexCounts.has(name))].sort()
  const duplicated = stable([...counts, ...subindexCounts].filter(([, count]) => count !== 1).map(([name]) => name))
  return { ok: !dangling.length && !unindexed.length && !duplicated.length, dangling, unindexed, duplicated }
}

// --- active plan ----------------------------------------------------------------
const NO_PLAN = Object.freeze({ planRel: null, planAbs: null, statusRel: null, injectRel: null, via: 'none', others: Object.freeze([]) })

function scanPlanHeads(root, plansDirRel) {
  const plansDirAbs = confined(root, plansDirRel, 'plans.directory')
  let entries
  try {
    entries = fs.readdirSync(plansDirAbs, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return { found: [], broken: [] }
    throw error
  }
  const found = []
  // Folders whose head was meant as a head (a `작업 id:` line) but does not parse: a typo there
  // must not make the folder disappear, so they are listed instead of skipped.
  const broken = []
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    const rel = `${plansDirRel}/${entry.name}`
    const statusRel = `${rel}/${STATUS_FILE}`
    let statusAbs
    try {
      statusAbs = confined(root, statusRel, 'plan status')
    } catch { continue }
    let text
    try {
      if (!fs.statSync(statusAbs).isFile()) continue
      text = fs.readFileSync(statusAbs, 'utf8')
    } catch { continue }
    const parsed = parseStatusHead(text, statusRel)
    if (parsed.errors.length > 0) {
      if (text.split('\n').some((line, i) => i > 0 && line.startsWith(`${STATUS_FIELDS[0]}:`))) broken.push({ rel, error: parsed.errors[0], mtimeMs: fs.statSync(statusAbs).mtimeMs })
      continue
    }
    found.push({ rel, abs: path.dirname(statusAbs), head: parsed.head, mtimeMs: fs.statSync(statusAbs).mtimeMs })
  }
  broken.sort((a, b) => (b.mtimeMs - a.mtimeMs) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  return { found, broken }
}

const RESUME_ATTACH_LINE = '사용자가 가리킨 폴더가 있으면 그 status.md 머리의 맡은 쪽·브랜치 줄을 자기 것으로 고친다(다음 턴부터 주입된다). 브랜치 줄을 고칠 수 없으면 `<git-dir>/work-context-active` 첫 줄에 폴더 경로를 적는다.'
const MAX_RESUME_CANDIDATES = 8

function resumeCandidateLines(root, plansDirRel) {
  let found
  try {
    found = scanPlanHeads(root, plansDirRel).found
  } catch { return [] }
  const candidates = found.filter((c) => c.head['상태'] !== STATUS_DONE)
  candidates.sort((a, b) => (b.mtimeMs - a.mtimeMs) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  return candidates.slice(0, MAX_RESUME_CANDIDATES).map((c) => `- ${c.head['작업 id']} · ${c.rel} · ${c.head['맡은 쪽']} · ${c.head['브랜치']}`)
}

function brokenPlanLines(root, plansDirRel) {
  let broken
  try {
    broken = scanPlanHeads(root, plansDirRel).broken
  } catch { return [] }
  if (broken.length === 0) return []
  return ['머리를 읽을 수 없는 계획 폴더 — 새로 만들기 전에 그 status.md 머리를 고친다:', ...broken.slice(0, MAX_BROKEN_PLANS).map((b) => `- ${b.rel} — ${b.error}`)]
}

function resolveActivePlan({ repoRoot, config, branch, ...options } = {}) {
  const settings = config || loadWorkContextConfig({ repoRoot, ...options })
  if (!settings.enabled || !settings.plans) return { ...NO_PLAN, others: [] }
  const root = settings.repoRoot
  // 1. per-worktree pointer: <git-dir>/work-context-active, first line wins.
  let first = null
  const pointerPath = path.join(absoluteGitDir(root, options), ACTIVE_POINTER_FILE)
  try {
    if (fs.statSync(pointerPath).isFile()) first = fs.readFileSync(pointerPath, 'utf8').split('\n')[0].trim().replace(/\/+$/, '')
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error
  }
  if (first) {
    const planAbs = confined(root, first, ACTIVE_POINTER_FILE)
    return { planRel: first, planAbs, statusRel: `${first}/${STATUS_FILE}`, injectRel: `${first}/${INJECT_FILE}`, via: 'pointer', others: [] }
  }
  // 2. scan <plans.directory>/*/status.md for this branch.
  const { found } = scanPlanHeads(root, settings.plans.directory)
  const resolvedBranch = branch ?? currentBranch(root, options)
  const candidates = found
    .filter((c) => c.head['브랜치'] === resolvedBranch && c.head['상태'] !== STATUS_DONE)
    .map(({ rel, abs, mtimeMs }) => ({ rel, abs, mtimeMs }))
  if (candidates.length === 0) return { ...NO_PLAN, others: [] }
  candidates.sort((a, b) => (b.mtimeMs - a.mtimeMs) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))
  const [best, ...rest] = candidates
  return { planRel: best.rel, planAbs: best.abs, statusRel: `${best.rel}/${STATUS_FILE}`, injectRel: `${best.rel}/${INJECT_FILE}`, via: candidates.length > 1 ? 'newest' : 'scan', others: rest.map((c) => c.rel) }
}

// --- context --------------------------------------------------------------------
function loadContext({ startDir = process.cwd(), env = process.env, ...options } = {}) {
  const settings = loadWorkContextConfig({ repoRoot: startDir, env, ...options })
  if (!settings.enabled) return { enabled: false, settings }
  const root = settings.repoRoot
  const branch = currentBranch(root, { env, ...options })
  const plan = resolveActivePlan({ config: settings, branch, env, ...options })
  const ctx = {
    enabled: true, settings, root, branch, plan,
    statusAbs: null, injectAbs: null,
    statusText: null, statusParsed: null, statusError: null,
    injectText: null, injectParsed: null, injectError: null,
    planMdAbs: null, planText: null, planParsed: null,
    ledger: null, intentError: null, memory: null, memoryError: null,
  }
  if (plan.planRel) {
    ctx.statusAbs = confined(root, plan.statusRel, 'plan status')
    ctx.injectAbs = confined(root, plan.injectRel, 'plan inject')
    try {
      ctx.statusText = fs.readFileSync(ctx.statusAbs, 'utf8')
      ctx.statusParsed = parseStatusHead(ctx.statusText, plan.statusRel)
    } catch (error) { ctx.statusError = error.message }
    try {
      ctx.injectText = fs.readFileSync(ctx.injectAbs, 'utf8')
      ctx.injectParsed = parseInject(ctx.injectText, plan.injectRel)
    } catch (error) { ctx.injectError = error.message }
    // plan.md is optional: old folders may lack it, and nothing else in the folder is read here.
    ctx.planMdAbs = confined(root, `${plan.planRel}/${PLAN_FILE}`, 'plan file')
    try {
      ctx.planText = fs.readFileSync(ctx.planMdAbs, 'utf8')
      ctx.planParsed = parsePlan(ctx.planText)
    } catch { ctx.planText = null }
  }
  if (settings.intent) {
    try {
      ctx.ledger = loadIntentLedger({ repoRoot: root, config: settings })
    } catch (error) { ctx.intentError = error.message }
  }
  if (settings.memory) {
    try {
      ctx.memory = loadMemoryIndex({ config: settings })
    } catch (error) { ctx.memoryError = error.message }
  }
  return ctx
}

// --- rendering ------------------------------------------------------------------
function injectSectionLines(ctx, name) {
  const fileRel = ctx.plan.injectRel
  if (ctx.injectText === null) return [`${fileRel} 없음${ctx.injectError ? ` (${ctx.injectError})` : ''}`]
  if (name === '목표' && ctx.injectParsed.problems.length > 0 && ctx.injectParsed.missing.length === INJECT_SECTIONS.length) return [...ctx.injectParsed.problems]
  if (ctx.injectParsed.missing.includes(name)) return [`${fileRel}: '## ${name}' 절이 없다`]
  const body = ctx.injectParsed.sections[name] ?? ''
  if (body === '') return [`${fileRel}의 '## ${name}' 본문이 비었다`]
  if (name === '목표' && ctx.injectParsed.problems.length > 0) return [...ctx.injectParsed.problems, body]
  return [body]
}

// The 지금 column. An old head carries the stage itself (지금 단계 · 다음 한 가지). A new head leaves it
// to plan.md: its 지금 line, then the task rows whose 상태 is 진행 (with their table header). foldRows
// turns those rows into a count, for a host ceiling only.
function nowLines(ctx, { withCheck = true, foldRows = false } = {}) {
  const fileRel = ctx.plan.statusRel
  if (ctx.statusText === null) return [`${fileRel} 없음${ctx.statusError ? ` (${ctx.statusError})` : ''}`]
  if (ctx.statusParsed.errors.length > 0) return [...ctx.statusParsed.errors]
  const old = ctx.statusParsed.format === 'old'
  const fields = old ? NOW_FIELDS : NEW_NOW_FIELDS
  const shown = withCheck ? [...fields, CHECK_FIELD] : fields
  const verbatim = ctx.statusParsed.headLines.filter((line) => shown.some((field) => line.startsWith(`${field}:`)))
  const planRel = `${ctx.plan.planRel}/${PLAN_FILE}`
  const now = ctx.planParsed?.now ? [ctx.planParsed.now] : []
  if (old) return [...verbatim, ...now, `(source: ${fileRel}${now.length > 0 ? ` · ${planRel}` : ''})`]
  const active = ctx.planParsed ? activeRowLines(ctx.planParsed.rows) : []
  const rowCount = ctx.planParsed ? ctx.planParsed.rows.filter((row) => row.active).length : 0
  const rows = foldRows && rowCount > 0 ? [`진행 줄 ${rowCount}개 — 한도에 맞춰 줄였다. ${planRel} 의 과업 표를 연다`] : active
  return [...verbatim, ...now, ...rows, `(source: ${fileRel} · ${planRel})`]
}

// The 지금 line of plan.md: the nearest `지금:` line above the `## 과업` heading (anywhere when there is none).
const NOW_LINE = /^지금:\s*\S/
function parsePlan(text) {
  const lines = text.split('\n')
  const tasksAt = lines.findIndex((line) => /^##\s+과업/.test(line))
  let now = null
  for (let i = (tasksAt < 0 ? lines.length : tasksAt) - 1; i >= 0; i--) {
    if (NOW_LINE.test(lines[i])) { now = lines[i].trim(); break }
  }
  return { now, rows: planTaskRows(text) }
}

// Rows whose 상태 is 진행, each table's header and separator kept above its rows.
function activeRowLines(rows) {
  const out = []
  let header = null
  for (const row of rows.filter((item) => item.active)) {
    if (row.headerLine !== header) {
      header = row.headerLine
      out.push(row.headerLine)
      if (row.separatorLine) out.push(row.separatorLine)
    }
    out.push(row.line)
  }
  return out
}

const PHASE_TITLE = /^([^:]+):\s*(.+)$/

function intentAreaLine(stem, titles) {
  const groups = []
  for (const item of titles) {
    const at = item.indexOf(' ')
    const title = at < 0 ? '' : item.slice(at + 1)
    const phase = PHASE_TITLE.exec(title)
    if (!phase) {
      groups.push({ phase: null, items: [item] })
      continue
    }
    const short = `${item.slice(0, at)} ${phase[2].trim()}`
    const found = groups.find((group) => group.phase === phase[1].trim())
    if (found) found.items.push(short)
    else groups.push({ phase: phase[1].trim(), items: [short] })
  }
  if (groups.every((group) => group.phase === null)) return `- ${stem}: ${titles.join(' · ')}`
  const segments = groups.map((group) => group.phase === null ? group.items[0] : `${group.phase}: ${group.items.join(' · ')}`)
  return `- ${stem} · ${segments.join(' ‖ ')}`
}

// One line per file: its rule titles. A file whose titles cannot be read falls back to its
// description and the fallback is reported.
function intentLines(ctx) {
  const dirRel = ctx.settings.intent.directory
  if (ctx.intentError) return { lines: [`intent 디렉토리를 읽을 수 없다: ${dirRel} (${ctx.intentError})`], warns: [] }
  const warns = []
  const lines = ctx.ledger.areas.map((area) => {
    const stem = path.posix.basename(area.file, '.md')
    if (area.titles.length > 0) return intentAreaLine(stem, area.titles)
    warns.push(`WORK_CONTEXT_WARN: intent ${area.file} 규칙 제목을 읽지 못해 설명으로 대신했다`)
    return `- ${stem}: ${area.description ?? '설명 없음'}`
  })
  if (lines.length === 0) lines.push(`운영 결정 파일이 없다: ${dirRel}`)
  else lines.unshift(`${dirRel}/`)
  if (ctx.ledger.errors.length > 0) lines.push(`INTENT_LEDGER_INVALID ${ctx.ledger.errors.length}건: ${ctx.ledger.errors[0]}`)
  lines.push('본문은 해당 작업 전에 그 파일을 열어 읽는다.')
  return { lines, warns }
}

// tier 0 = whole index; 1 = first `###` section only; 2 = that section's link titles only (the text after
// the link is dropped); 3 = just the pointer. The first section holds the lines read on every task, so it
// goes last. Tiers 1 to 3 exist for hosts with a hard ceiling and always say so in the text.
function memoryLines(ctx, tier = 0) {
  if (ctx.memoryError) {
    const indexRel = `${ctx.settings.memory.directory}/${ctx.settings.memory.index}`
    return [`${indexRel} 읽기 실패: ${ctx.memoryError}`]
  }
  const { indexRel, listLines } = ctx.memory
  if (tier === 3) return [indexRel, `메모리 인덱스는 한도에 맞춰 줄였다 — ${indexRel} 를 직접 연다`]
  if (tier === 1 || tier === 2) {
    const second = listLines.findIndex((line, i) => i > 0 && line.startsWith('### '))
    if (!listLines[0]?.startsWith('### ') || second < 0) return null
    const first = listLines.slice(0, second)
    const shown = tier === 1 ? first : first.map((line) => MEMORY_LINK_TITLE.exec(line)?.[1] ?? line)
    return [indexRel, ...shown, `${tier === 1 ? '나머지 절은' : '첫 절의 설명과 나머지 절은'} 한도에 맞춰 줄였다 — ${indexRel} 를 직접 연다`]
  }
  return [indexRel, ...listLines, '해당 줄의 상세 파일은 그 작업 전에 연다.']
}

// The four columns that live in plan files; post-edit re-injects only the ones that changed.
const PLAN_COLUMNS = Object.freeze(['목표', DIRECTION_SECTION, '지금', '지시', '읽을 곳'])
function planColumnLines(ctx, key, { withCheck = true, foldRows = false } = {}) {
  if (key === '지금') return nowLines(ctx, { withCheck, foldRows })
  if (key === DIRECTION_SECTION) return directionLines(ctx)
  return injectSectionLines(ctx, key)
}

// --- 방향 ---------------------------------------------------------------------------
// One item per '- ' line: '- <rule> — "<user phrase>" · 어기면: <what shows>'. Its key is the rule part with
// spacing and punctuation dropped, so a brief that copies the line matches however it wraps or quotes it.
function directionBody(parsed) {
  return parsed && parsed.sections ? parsed.sections[DIRECTION_SECTION] ?? null : null
}
function normalizeText(text) {
  return String(text).toLowerCase().replace(/[\s"'`“”‘’「」『』.,·:;()[\]{}<>—–\-_*#>|!?~]/g, '')
}
function directionItems(body) {
  if (!body) return []
  return body.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('- ') && !/^- 없음\s*$/.test(line)).map((line) => {
    const rule = line.slice(2).split(/\s+—\s+"|\s+·\s*어기면\s*:/)[0]
    return { line, key: normalizeText(rule) }
  }).filter((item) => item.key.length > 0)
}
function directionLines(ctx) {
  if (ctx.injectText === null || !ctx.injectParsed) return []
  const body = directionBody(ctx.injectParsed)
  return body ? [body] : []
}
function missingDirections(items, text) {
  if (items.length === 0 || DIRECTION_EXEMPT.test(text)) return []
  const have = normalizeText(text)
  return items.filter((item) => !have.includes(item.key))
}
const DIRECTION_HOW = '방향 칸을 지시서(카드)에 줄째 그대로 옮긴다. 이 일꾼의 일에 걸리지 않으면 지시서에 "방향: 해당 없음 — <까닭>" 한 줄을 적는다'
const DIRECTION_ASK = '방향 — 내보내는 것(커밋·PR·일꾼 지시서)이 이 줄과 어긋나면 내보내지 않고 그 하나만 사용자에게 묻는다. 방향은 사용자만 바꾼다'

// Plan folders this folder points at (links like ](../<folder>/...) in inject.md and spec.md). Their 방향
// lines missing here mean the user's direction did not move into the new folder.
const PLAN_LINK = /\]\(\.\.\/([^/)\s]+)\//g
function linkedDirectionGaps(ctx) {
  if (!ctx.plan.planRel || !ctx.statusAbs) return []
  const dir = path.dirname(ctx.statusAbs)
  const plansAbs = path.dirname(dir)
  const own = path.basename(dir)
  const texts = [ctx.injectText ?? '']
  try { texts.push(fs.readFileSync(path.join(dir, 'spec.md'), 'utf8')) } catch { /* optional */ }
  const names = new Set()
  for (const text of texts) for (const m of text.matchAll(PLAN_LINK)) if (m[1] !== own) names.add(m[1])
  const mine = normalizeText(directionBody(ctx.injectParsed) ?? '')
  const gaps = []
  for (const name of names) {
    let other
    try { other = fs.readFileSync(path.join(plansAbs, name, INJECT_FILE), 'utf8') } catch { continue }
    const items = directionItems(directionBody(parseInject(other, name)))
    if (items.length === 0 || mine.includes(normalizeText(name))) continue
    const missing = items.filter((item) => !mine.includes(item.key))
    if (missing.length > 0) gaps.push({ name, missing })
  }
  return gaps
}
function columnText(heading, lines) {
  return [`## ${heading}`, ...lines].join('\n')
}

function localDate(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

// Length limits warn, never block: a warning line names the column, its size and the limit.
function lengthWarnings(ctx) {
  const out = []
  if (!ctx.plan.planRel) return out
  const warn = (key, label, n, max) => out.push({ key, text: `WORK_CONTEXT_WARN: ${label} ${n}자 — 상한 ${max}` })
  if (ctx.injectText !== null && !ctx.injectParsed.missing.includes('지시')) {
    const body = ctx.injectParsed.sections['지시'] ?? ''
    body.split('\n').filter((line) => line.trim() !== '').forEach((line, i) => {
      if (line.length > DIRECTIVE_LINE_LIMIT) warn('지시', `지시 ${i + 1}번째 줄`, line.length, DIRECTIVE_LINE_LIMIT)
      const ended = /\(끝: (\d{4}-\d{2}-\d{2})\)/.exec(line)
      if (ended && ended[1] < localDate()) out.push({ key: '지시', text: `WORK_CONTEXT_WARN: 지시 ${i + 1}번째 줄 끝난 날 지남(${ended[1]}) — 이번 턴에 걷어 낸다` })
    })
    if (body.length > DIRECTIVE_SECTION_LIMIT) warn('지시', '지시 칸', body.length, DIRECTIVE_SECTION_LIMIT)
  }
  const direction = ctx.injectText !== null && ctx.injectParsed ? directionBody(ctx.injectParsed) : null
  if (direction) {
    direction.split('\n').filter((line) => line.trim() !== '').forEach((line, i) => {
      if (line.length > DIRECTION_LINE_LIMIT) warn(DIRECTION_SECTION, `방향 ${i + 1}번째 줄`, line.length, DIRECTION_LINE_LIMIT)
    })
    if (direction.length > DIRECTION_SECTION_LIMIT) warn(DIRECTION_SECTION, '방향 칸', direction.length, DIRECTION_SECTION_LIMIT)
  }
  if (ctx.statusParsed && ctx.statusParsed.errors.length === 0) {
    for (const message of ctx.statusParsed.warnings) out.push({ key: '지금', text: `WORK_CONTEXT_WARN: ${message}` })
    if (ctx.statusParsed.format === 'old') {
      for (const field of OLD_ONLY_FIELDS) {
        const n = ctx.statusParsed.head[field].length
        if (n > HEAD_FIELD_LIMIT) warn('지금', field, n, HEAD_FIELD_LIMIT)
      }
    } else if (!ctx.planParsed?.now) {
      out.push({ key: '지금', text: `WORK_CONTEXT_WARN: ${ctx.plan.planRel}/${PLAN_FILE} 에 '지금:' 줄이 없다 — '## 과업' 바로 위에 '지금: <과업 id> — <다음 행동 또는 기다리는 조건>' 한 줄을 둔다` })
    } else {
      const n = ctx.planParsed.now.slice('지금:'.length).trim().length
      if (n > HEAD_FIELD_LIMIT) warn('지금', '지금 줄', n, HEAD_FIELD_LIMIT)
    }
  }
  return out
}

// --- plan folder shape ---------------------------------------------------------------
// Three checks on how the folder is written: text under the status.md head, long plan rows, and task
// cards left behind for finished tasks. They stat tasks/, so only the full injection runs them: never a
// turn, never a plan-file edit. Each kind is one WARN line with a count and the first few names. Checks
// on files the folder no longer keeps (design files, evidence links) are gone. Nothing blocks.
function namesOf(items) {
  const shown = items.slice(0, WARN_NAME_COUNT).join(' · ')
  return items.length > WARN_NAME_COUNT ? `${shown} 외 ${items.length - WARN_NAME_COUNT}` : shown
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
const isSeparatorRow = (cells) => cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell))
const rowId = (cell) => cell.replace(/^\[([^\]]*)\]\([^)]*\)$/, '$1').replace(/[`*]/g, '').trim()

// Rows of the tables under `## 과업` in plan.md. A row is done when its 상태 column starts with
// 끝남 and running when it starts with 진행. An older table without a 상태 header counts a cell from
// the third column on that starts with 끝남, so a result text that begins with 끝남 does not; it has
// no running rows.
function planTaskRows(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^##\s+과업/.test(line))
  if (start < 0) return []
  const rows = []
  let header = null
  let headerLine = null
  let separatorLine = null
  let sawSeparator = false
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (/^##\s/.test(line)) break
    if (!line.trimStart().startsWith('|')) { header = null; sawSeparator = false; continue }
    const cells = splitRow(line)
    if (header === null) { header = cells; headerLine = line; separatorLine = null; sawSeparator = false; continue }
    if (!sawSeparator) { sawSeparator = isSeparatorRow(cells); if (sawSeparator) { separatorLine = line; continue } }
    const statusColumn = header.indexOf('상태')
    const state = statusColumn >= 0 ? (cells[statusColumn] || '') : null
    const done = state !== null ? state.startsWith('끝남') : cells.slice(2).some((cell) => cell.startsWith('끝남'))
    rows.push({ id: rowId(cells[0] || ''), length: line.length, done, active: state !== null && state.startsWith('진행'), line, headerLine, separatorLine })
  }
  return rows
}

function structureWarnings(ctx) {
  if (ctx.structureWarns) return ctx.structureWarns
  const out = []
  ctx.structureWarns = out
  if (!ctx.plan.planRel || !ctx.statusAbs) return out
  const warn = (kind, count, text) => out.push({ kind, count, text: `WORK_CONTEXT_WARN: ${text}` })
  const dir = path.dirname(ctx.statusAbs)
  const body = ctx.statusParsed && ctx.statusParsed.errors.length === 0 ? ctx.statusParsed.body : null
  if (body && body.lines > 0) warn('머리 밑 본문', body.lines, `status.md 머리 밑에 본문 ${body.lines}줄(절 제목 ${body.headings} · 표 ${body.tableLines}줄) — status.md 는 머리만 둔다`)
  const rows = ctx.planParsed ? ctx.planParsed.rows : []
  const long = rows.filter((row) => row.length > PLAN_ROW_LIMIT)
  if (long.length > 0) warn('긴 plan 줄', long.length, `plan.md 과업 표 ${long.length}줄이 ${PLAN_ROW_LIMIT}자를 넘는다 — ${namesOf(long.map((row) => `${row.id} ${row.length}자`))}`)
  for (const gap of linkedDirectionGaps(ctx)) warn('빠진 방향', gap.missing.length, `이 폴더가 가리키는 ${gap.name} 의 방향 ${gap.missing.length}줄이 이 폴더 방향 칸에 없다 — ${namesOf(gap.missing.map((item) => item.line.slice(2, 40)))}. 옮기거나, 이 일에 걸리지 않으면 방향 칸에 "- ${gap.name}: 걸리지 않음 — <까닭>" 을 적는다`)
  const leftover = rows.filter((row) => row.done && /^[\w.가-힣-]+$/.test(row.id) && fs.existsSync(path.join(dir, 'tasks', `${row.id}.md`)))
  if (leftover.length > 0) warn('남은 카드', leftover.length, `plan.md 에서 끝남인 과업의 카드가 남아 있다 ${leftover.length}개 — ${namesOf(leftover.map((row) => `${row.id}.md`))}`)
  return out
}

// The shape warnings as one line, used only when the full text would not fit the host ceiling.
function groupedShapeLine(shape) {
  const total = shape.reduce((sum, item) => sum + item.count, 0)
  return `WORK_CONTEXT_WARN: 계획 폴더 꼴 경고 ${total}건 — ${shape.map((item) => `${item.kind} ${item.count}`).join(' · ')} (render --mode full 로 전부 본다)`
}

function memoryTierWarn(ctx, tier) {
  if (tier === 1) return 'WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절로 줄였다'
  if (tier === 2) return 'WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절의 제목만으로 줄였다'
  if (tier === 3) return `WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 가리킴 한 줄로 줄였다 — 매번 읽을 줄도 빠졌다. 일을 시작하거나 맡기기 전에 ${ctx.memory.indexRel} 를 연다`
  return null
}

const WRITE_RULE_LINE = '적는 법: 사용자 말에 먼저 답한다(첫 도구 호출 전에 한두 줄). 확정·범위 바뀜은 spec, 이 일 동안 계속 지킬 지시(오늘 밤까지처럼 끝나는 날 포함)는 inject 지시 줄에 적는다. 반응·질문·한 번 하고 끝나는 명령은 적지 않는다 — work-context 스킬 4절'

function assembleFull(ctx, { tier: memoryTier = 0, grouped: groupShape = false, splitMemory = false, foldRows = false } = {}) {
  const columns = []
  const head = []
  const warns = []
  if (ctx.plan.planRel) {
    head.push(`WORK_CONTEXT full · 계획 폴더: ${ctx.plan.planRel} · checkout: ${ctx.root}`)
    if (ctx.plan.others.length > 0) head.push(`같은 브랜치의 다른 계획 폴더: ${ctx.plan.others.join(', ')}`)
    head.push(WRITE_RULE_LINE)
    columns.push({ label: '목표', text: columnText('목표', planColumnLines(ctx, '목표')) })
    const direction = directionLines(ctx)
    if (direction.length > 0) columns.push({ label: DIRECTION_SECTION, text: columnText(DIRECTION_ASK, direction) })
    columns.push({ label: '지금', text: columnText('지금', planColumnLines(ctx, '지금', { foldRows })) })
    columns.push({ label: '지시', text: columnText('지시', planColumnLines(ctx, '지시')) })
    columns.push({ label: '읽을 곳', text: columnText('읽을 곳', planColumnLines(ctx, '읽을 곳')) })
    warns.push(...lengthWarnings(ctx).map((w) => w.text))
    const shape = structureWarnings(ctx)
    warns.push(...(groupShape && shape.length > 0 ? [groupedShapeLine(shape)] : shape.map((item) => item.text)))
  } else {
    head.push(`WORK_CONTEXT full · 계획 폴더: 없음 · checkout: ${ctx.root}`)
    const missing = [`이 브랜치(${ctx.branch})에 맡은 계획 폴더가 없다. 일을 시작하면 work-context 스킬대로 계획 폴더를 만든다.`]
    const resume = resumeCandidateLines(ctx.root, ctx.settings.plans.directory)
    if (resume.length > 0) missing.push(...resume, RESUME_ATTACH_LINE)
    missing.push(...brokenPlanLines(ctx.root, ctx.settings.plans.directory))
    columns.push({ label: null, text: missing.join('\n') })
  }
  if (ctx.settings.intent) {
    const intent = intentLines(ctx)
    columns.push({ label: 'intent', text: columnText('운영 결정 인덱스', intent.lines) })
    warns.push(...intent.warns)
  }
  if (ctx.settings.memory && !splitMemory) {
    const lines = memoryLines(ctx, memoryTier)
    if (lines === null) return null
    columns.push({ label: '메모리', text: columnText('메모리 인덱스', lines) })
    const narrowed = ctx.memoryError ? null : memoryTierWarn(ctx, memoryTier)
    if (narrowed) warns.push(narrowed)
  }
  const bodyChars = columns.reduce((sum, col) => sum + col.text.length, 0)
  if (bodyChars > MAX_FULL_CHARS) {
    const sizes = columns.filter((col) => col.label).map((col) => `${col.label} ${col.text.length}`).join(' · ')
    warns.push(`WORK_CONTEXT_WARN: 전체 ${bodyChars}자 — 상한 ${MAX_FULL_CHARS} · ${sizes}`)
  }
  const blocks = [[...head, ...warns].join('\n'), ...columns.map((col) => col.text)]
  return { blocks, columns, text: blocks.join('\n\n') }
}

function cutFull(built, keep) {
  let at = 0
  const lost = []
  built.blocks.forEach((block, i) => {
    const end = at + block.length
    if (end > keep && i > 0) { const label = built.columns[i - 1].label; if (label) lost.push(at < keep ? `${label}(일부)` : label) }
    at = end + 2
  })
  return `${Array.from(built.text).slice(0, keep).join('')}\n잘림: ${lost.join(', ') || '끝부분'}`
}

// Every column is always injected, within the host ceiling. Past MAX_FULL_CHARS a WARN line gives each
// column's size. Past the ceiling the shape warnings are first folded into one line (they are upkeep
// notices, not what the work reads), then the memory index is narrowed (first section, then a pointer),
// then the running plan rows become a count, and only then is the text cut, with a note naming what was
// lost. The goal, the 지금 line and the directives come first, so a cut reaches them only when they alone
// are over the ceiling.
// With splitMemory the memory index is left out: the host runs a second hook that carries it as its own
// string (buildMemoryText), so nothing here has to shrink to make room for it.
function buildFullText(ctx, { maxChars = HARD_FULL_CHARS, maxEnvelopeBytes = null, splitMemory = false } = {}) {
  const fits = (text) => text.length <= maxChars && (maxEnvelopeBytes === null || Buffer.byteLength(hookJson('UserPromptSubmit', text), 'utf8') <= maxEnvelopeBytes)
  const foldable = Boolean(ctx.plan.planRel) && structureWarnings(ctx).length > 1
  const withMemory = Boolean(ctx.settings.memory) && !splitMemory
  const rows = ctx.planParsed ? ctx.planParsed.rows.some((row) => row.active) : false
  const attempts = [{ tier: 0, grouped: false }]
  if (foldable) attempts.push({ tier: 0, grouped: true })
  if (withMemory) for (const tier of [1, 2, 3]) attempts.push({ tier, grouped: foldable })
  if (rows) attempts.push({ tier: withMemory ? 3 : 0, grouped: foldable, foldRows: true })
  ctx.shapeGrouped = false
  let last = null
  for (const attempt of attempts) {
    const built = assembleFull(ctx, { ...attempt, splitMemory })
    if (built === null) continue
    if (fits(built.text)) { ctx.shapeGrouped = attempt.grouped; return built.text }
    last = built
    ctx.shapeGrouped = attempt.grouped
  }
  let keep = Math.min(maxChars - CUT_NOTE_RESERVE, last.text.length)
  let cut = cutFull(last, keep)
  while (!fits(cut) && keep > 0) { keep = Math.floor(keep * 0.97); cut = cutFull(last, keep) }
  return cut
}

// The memory index alone, for the hosts that measure each hook's string apart (Claude Code). It narrows by
// the same tiers as the shared text, but only when the index is too big for a ceiling of its own.
function buildMemoryText(ctx, { maxChars = HARD_FULL_CHARS } = {}) {
  const head = `WORK_CONTEXT memory · checkout: ${ctx.root}`
  let text = ''
  for (const tier of [0, 1, 2, 3]) {
    const lines = memoryLines(ctx, tier)
    if (lines === null) continue
    const narrowed = ctx.memoryError ? null : memoryTierWarn(ctx, tier)
    text = [[head, ...(narrowed ? [narrowed] : [])].join('\n'), columnText('메모리 인덱스', lines)].join('\n\n')
    if (text.length <= maxChars) return text
  }
  return `${Array.from(text).slice(0, maxChars - CUT_NOTE_RESERVE).join('')}\n잘림: 메모리(일부)`
}

// The length and head-shape warnings, as text. A turn repeats them until the files are fixed; nothing
// else is said on a turn but undelivered check findings.
function warningText(ctx, skip = []) {
  return lengthWarnings(ctx).map((w) => w.text).filter((text) => !skip.includes(text)).join('\n')
}

// --- fingerprint + per-session records -------------------------------------------
// Per-column fingerprints record what this session was last shown, so post-edit
// can re-inject only the columns that changed. The 점검 line is left out of the
// 지금 fingerprint: rewriting it never re-injects the head.
function hashOf(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function columnPrints(ctx) {
  if (!ctx.plan.planRel) return {}
  return Object.fromEntries(PLAN_COLUMNS.map((key) => [key, hashOf(planColumnLines(ctx, key, { withCheck: false }).join('\n'))]))
}

// The stage this session was last shown: plan.md's 지금 line for a new head, 지금 단계 for an old one.
function headState(ctx) {
  const parsed = ctx.statusParsed && ctx.statusParsed.errors.length === 0 ? ctx.statusParsed : null
  if (!parsed) return { stage: null }
  return { stage: parsed.format === 'old' ? (parsed.head['지금 단계'] ?? null) : (ctx.planParsed?.now ?? null) }
}

function fingerprintOf(ctx) {
  const prints = columnPrints(ctx)
  return hashOf(`${ctx.plan.planRel ?? ''}\n${PLAN_COLUMNS.map((key) => prints[key] ?? '').join('\n')}`)
}

function recordDirectory(env = process.env) {
  if (env.CLAUDE_PLUGIN_DATA) return env.CLAUDE_PLUGIN_DATA
  if (env.XDG_CACHE_HOME) return path.join(env.XDG_CACHE_HOME, 'work-context')
  return path.join(os.homedir(), '.cache', 'work-context')
}

function recordPath(sessionId, root, env = process.env) {
  return path.join(recordDirectory(env), `${createHash('sha256').update(`${sessionId}${root}`, 'utf8').digest('hex')}.json`)
}

function readRecord(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!data || data.version !== RECORD_VERSION || typeof data.fingerprint !== 'string') return null
    return data
  } catch { return null }
}

function writeRecord(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    // write beside, then rename: a hook that reads while another writes never sees half a file
    const temp = `${file}.${process.pid}.tmp`
    fs.writeFileSync(temp, JSON.stringify(data))
    fs.renameSync(temp, file)
  } catch { /* records never block injection */ }
}

// A Claude subagent shares its parent's session_id; its own record keeps what it was shown apart
// from what the parent was shown.
function sessionIdOf(input) {
  if (!input || typeof input.session_id !== 'string' || !input.session_id) return null
  return typeof input.agent_id === 'string' && input.agent_id ? `${input.session_id}:${input.agent_id}` : input.session_id
}

function writeFullRecord(file, input, ctx, extra = {}) {
  writeRecord(file, { version: RECORD_VERSION, session_id: sessionIdOf(input), root: ctx.root, fingerprint: fingerprintOf(ctx), fields: columnPrints(ctx), head: headState(ctx), plan_folder: ctx.plan.planRel, updated_at: new Date().toISOString(), ...extra })
}

function sameFile(root, filePath, targetAbs) {
  const abs = path.isAbsolute(filePath) ? filePath : path.join(root, filePath)
  try {
    return fs.realpathSync(abs) === fs.realpathSync(targetAbs)
  } catch {
    return path.normalize(abs) === path.normalize(targetAbs)
  }
}

// --- hook modes -------------------------------------------------------------------
function hookJson(eventName, text) {
  return `${JSON.stringify({ hookSpecificOutput: { hookEventName: eventName, additionalContext: text } })}\n`
}

function failText(error, root = null) {
  return `WORK_CONTEXT_FAILED: ${error.message} — .work-context.json과 계획 폴더를 확인한다${root ? ` (${root})` : ''}`
}

// Never consult CLAUDE_PROJECT_DIR: the desktop app passes the primary checkout
// there even for worktree sessions, which would inject another branch's plan.
function startDirFromInput(input) {
  if (input && typeof input.cwd === 'string' && input.cwd) return input.cwd
  return process.cwd()
}

// --- check session files ------------------------------------------------------------
// A work session and its check session share <git-dir>/work-context/ (outside git, one per worktree):
//  - session.json   written here at session start: {session_id, transcript_path, host, cwd, at}
//  - findings.jsonl appended by the check session, one finding per line: {id, at, kind, severity, plan_rev, text, review?}
//  - delivered.json written here: {ids: [...], findings_size, findings_mtime_ms, at}. ids are the findings
//    already injected; the size and time are those of findings.jsonl when every finding in it was injected,
//    so a hook after a tool call can tell "nothing new" from two file stats.
// A check session runs with WORK_CONTEXT_ROLE=checker: it gets the session-start text, and nothing here
// writes session.json or delivered.json or injects findings or turn text for it.
const STATE_DIR = 'work-context'
const SESSION_FILE = 'session.json'
const FINDINGS_FILE = 'findings.jsonl'
const DELIVERED_FILE = 'delivered.json'
const CHECKER_ROLE = 'checker'
const LOCK_STALE_MS = 10000
const isChecker = (env) => Boolean(env) && env.WORK_CONTEXT_ROLE === CHECKER_ROLE

function writeJsonFile(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // write beside, then rename: a reader never sees half a file
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify(data)}\n`)
  fs.renameSync(temp, file)
}

// The git dir found by walking up from startDir without running git: `.git` is the dir itself, or a
// file whose `gitdir:` line names it (a linked worktree).
function gitDirByWalk(startDir) {
  let dir = path.resolve(startDir)
  for (;;) {
    const dotGit = path.join(dir, '.git')
    try {
      const stat = fs.statSync(dotGit)
      if (stat.isDirectory()) return fs.realpathSync(dotGit)
      const named = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))
      return named ? fs.realpathSync(path.resolve(dir, named[1].trim())) : null
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') return null
    }
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

function writeSessionFile(ctx, input, host, env) {
  // a subagent shares the session id of the session it serves; the work session's own line stays
  if (isChecker(env) || !input || typeof input.session_id !== 'string' || !input.session_id || input.agent_id) return
  try {
    writeJsonFile(path.join(absoluteGitDir(ctx.root, { env }), STATE_DIR, SESSION_FILE), {
      session_id: input.session_id,
      transcript_path: typeof input.transcript_path === 'string' && input.transcript_path ? input.transcript_path : null,
      host: host || 'unknown',
      cwd: startDirFromInput(input),
      at: new Date().toISOString(),
    })
  } catch { /* the check session reports a missing session file; injection goes on */ }
}

function readDelivered(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, DELIVERED_FILE), 'utf8'))
    if (data && Array.isArray(data.ids)) return { ...data, ids: data.ids.filter((id) => typeof id === 'string') }
  } catch { /* none yet */ }
  return { ids: [], findings_size: null, findings_mtime_ms: null }
}

// Two stats and one small read: true when findings.jsonl changed since every finding in it was injected.
function findingsMayBeNew(dir) {
  let stat
  try { stat = fs.statSync(path.join(dir, FINDINGS_FILE)) } catch { return false }
  const delivered = readDelivered(dir)
  return !(delivered.findings_size === stat.size && delivered.findings_mtime_ms === stat.mtimeMs)
}

function acquireLock(lock) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.closeSync(fs.openSync(lock, 'wx'))
      return true
    } catch (error) {
      if (error.code !== 'EEXIST') return false
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs <= LOCK_STALE_MS) return false
        fs.unlinkSync(lock)
      } catch { /* gone meanwhile: try again */ }
    }
  }
  return false
}

// Findings not injected yet, in file order. choose(pending) returns the ones that go out now; they are
// marked delivered before the hook prints. A hook that finds another one holding the lock says nothing:
// the findings go out once, at whichever hook gets there first.
function takeFindings(dir, choose) {
  const lock = path.join(dir, `${DELIVERED_FILE}.lock`)
  if (!acquireLock(lock)) return []
  try {
    const findingsPath = path.join(dir, FINDINGS_FILE)
    let stat
    let text
    try {
      stat = fs.statSync(findingsPath)
      text = fs.readFileSync(findingsPath, 'utf8')
    } catch { return [] }
    const delivered = readDelivered(dir)
    const known = new Set(delivered.ids)
    const pending = []
    for (const line of text.split('\n')) {
      if (!line.trim()) continue
      let item
      try { item = JSON.parse(line) } catch { continue }
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || known.has(item.id)) continue
      known.add(item.id)
      pending.push(item)
    }
    const chosen = pending.length > 0 ? choose(pending) : []
    const complete = chosen.length === pending.length
    if (chosen.length > 0 || delivered.findings_size !== stat.size || delivered.findings_mtime_ms !== stat.mtimeMs) {
      writeJsonFile(path.join(dir, DELIVERED_FILE), {
        ids: [...delivered.ids, ...chosen.map((item) => item.id)],
        findings_size: complete ? stat.size : null,
        findings_mtime_ms: complete ? stat.mtimeMs : null,
        at: new Date().toISOString(),
      })
    }
    return chosen
  } catch { return [] } finally {
    try { fs.unlinkSync(lock) } catch { /* already gone */ }
  }
}

function findingLines(item) {
  const label = [item.kind === 'review' ? '검토' : '지적', item.severity === 'urgent' ? '급함' : null, item.plan_rev !== undefined && item.plan_rev !== null ? `계획 개정 ${item.plan_rev}` : null].filter(Boolean).join(' · ')
  const lines = [`- [${item.id}] ${label}: ${typeof item.text === 'string' ? item.text : JSON.stringify(item.text ?? '')}`]
  const review = item.review && typeof item.review === 'object' ? item.review : null
  if (review) {
    lines.push(`  판정: ${review.verdict ?? '?'}${review.rev !== undefined && review.rev !== null ? ` · 개정 ${review.rev}` : ''}`)
    for (const c of Array.isArray(review.criteria) ? review.criteria : []) lines.push(`  - ${c?.id ?? '?'}: ${c?.result ?? '?'}${c?.evidence ? ` — ${c.evidence}` : ''}`)
  }
  return lines.join('\n')
}

function findingsBlock(items, dir) {
  return [`WORK_CONTEXT 점검 지적 ${items.length}건 — 점검 세션이 남겼다(${path.join(dir, FINDINGS_FILE)}). 고치기는 이 세션이 한다`, ...items.map(findingLines)].join('\n')
}

// The parts a hook is about to print, plus as many new findings as fit the host ceiling. Findings that do
// not fit wait for the next hook. A single finding too big on its own is cut, and the cut says where the
// whole text is.
function withFindings(parts, { dir, env, maxEnvelopeBytes = null, eventName, maxChars = HARD_FULL_CHARS }) {
  const joined = (extra) => [...parts, ...(extra ? [extra] : [])].filter((part) => part).join('\n\n')
  if (!dir || isChecker(env)) return joined(null)
  const fits = (text) => text.length <= maxChars && (maxEnvelopeBytes === null || Buffer.byteLength(hookJson(eventName, text), 'utf8') <= maxEnvelopeBytes)
  let cutOne = null
  const chosen = takeFindings(dir, (pending) => {
    const out = []
    for (const item of pending) {
      if (!fits(joined(findingsBlock([...out, item], dir)))) break
      out.push(item)
    }
    if (out.length === 0 && parts.filter((part) => part).length === 0) {
      const whole = findingsBlock([pending[0]], dir)
      const note = `\n잘림: 지적 ${pending[0].id} — 전문은 ${path.join(dir, FINDINGS_FILE)} 에 있다`
      let keep = Math.min(whole.length, maxChars - note.length)
      while (keep > 0 && !fits(Array.from(whole).slice(0, keep).join('') + note)) keep = Math.floor(keep * 0.97)
      cutOne = Array.from(whole).slice(0, keep).join('') + note
      out.push(pending[0])
    }
    return out
  })
  if (chosen.length === 0) return joined(null)
  return joined(cutOne ?? findingsBlock(chosen, dir))
}

// What this session has not been shown of the plan folder: all of it when its record knows nothing of this
// folder; otherwise only the columns that changed, and one line when the 지금 line (지금 단계 in an old
// head) moved. null when nothing changed.
const STAGE_CHANGED_LINE = (ctx) => `${ctx.statusParsed?.format === 'old' ? '지금 단계가' : '지금 줄이'} 바뀌었다 — 지시 칸에 끝난 지시가 남았으면 걷어 낸다.`
function planDelta(ctx, record, opts) {
  if (!record || !record.fields || typeof record.fields !== 'object' || (record.plan_folder ?? null) !== (ctx.plan.planRel ?? null)) {
    return { text: buildFullText(ctx, opts), full: true, warns: [] }
  }
  if (!ctx.plan.planRel) return null
  const prints = columnPrints(ctx)
  const changed = PLAN_COLUMNS.filter((key) => (record.fields[key] ?? (key === DIRECTION_SECTION ? hashOf('') : undefined)) !== prints[key])
  if (changed.length === 0) return null
  const now = headState(ctx).stage
  const before = record.head ? record.head.stage ?? null : null
  const warns = lengthWarnings(ctx).filter((w) => changed.includes(w.key)).map((w) => w.text)
  const shown = (key) => {
    const lines = planColumnLines(ctx, key)
    if (key !== DIRECTION_SECTION) return columnText(key, lines)
    return columnText(DIRECTION_ASK, lines.length > 0 ? lines : ['- 없음 (방향 칸을 지웠다)'])
  }
  const blocks = [[`WORK_CONTEXT update · 바뀐 칸: ${changed.join(', ')}`, ...warns].join('\n'), ...changed.map(shown)]
  if (before !== null && now !== null && before !== now) blocks.push(STAGE_CHANGED_LINE(ctx))
  return { text: blocks.join('\n\n'), full: false, warns }
}

function stateDirOf(ctx, env) {
  try { return path.join(absoluteGitDir(ctx.root, { env }), STATE_DIR) } catch { return null }
}

function runSessionStart({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false, host = null } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const sessionId = sessionIdOf(input)
    if (sessionId) writeFullRecord(recordPath(sessionId, ctx.root, env), input, ctx)
    writeSessionFile(ctx, input, host, env)
    writeStdout(hookJson('SessionStart', buildFullText(ctx, { maxEnvelopeBytes, splitMemory })))
  } catch (error) { writeStdout(hookJson('SessionStart', failText(error, root))) }
  return 0
}

// The memory index as its own hook output. Session start (compact included) always carries it; a turn
// carries it only for a session that has no record of being shown it. Without a session id a turn says
// nothing: nothing is repeated every turn. Its record is a file of its own: this hook and the full-text
// hook run side by side.
function runMemory({ input, event, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  let root = null
  try {
    if (event === 'UserPromptSubmit' && isChecker(env)) return 0
    const sessionId = sessionIdOf(input)
    if (event === 'UserPromptSubmit' && !sessionId) return 0
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled || !ctx.settings.memory) return 0
    root = ctx.root
    const file = sessionId ? recordPath(`${sessionId}:memory`, ctx.root, env) : null
    if (event === 'UserPromptSubmit' && file && fs.existsSync(file)) return 0
    if (file) writeRecord(file, { version: RECORD_VERSION, session_id: sessionId, root: ctx.root, shown: 'memory', updated_at: new Date().toISOString() })
    writeStdout(hookJson(event, buildMemoryText(ctx)))
  } catch (error) { writeStdout(hookJson(event, failText(error, root))) }
  return 0
}

// A turn carries no goal and no checklist. It says only what the session has not seen: plan columns
// changed outside a hooked edit (the whole text for a session never shown this folder), the length and
// head-shape warnings while they hold, and check findings not injected yet. Otherwise nothing.
function runTurn({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false } = {}) {
  let root = null
  try {
    if (isChecker(env)) return 0
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const parts = []
    const sessionId = sessionIdOf(input)
    let delta = null
    if (sessionId) {
      const file = recordPath(sessionId, ctx.root, env)
      delta = planDelta(ctx, readRecord(file), { maxEnvelopeBytes, splitMemory })
      if (delta) {
        writeFullRecord(file, input, ctx)
        parts.push(delta.text)
      }
    }
    if (!delta || !delta.full) parts.push(warningText(ctx, delta ? delta.warns : []))
    parts.push(checkerStaleText(stateDirOf(ctx, env)))
    const text = withFindings(parts, { dir: stateDirOf(ctx, env), env, maxEnvelopeBytes, eventName: 'UserPromptSubmit' })
    if (text) writeStdout(hookJson('UserPromptSubmit', text))
  } catch (error) { writeStdout(hookJson('UserPromptSubmit', failText(error, root))) }
  return 0
}

// Codex edits via apply_patch: its tool_input carries no file_path, only the
// patch text. Collect every candidate path: the known file fields plus any
// apply_patch "*** (Add|Update|Delete) File:" / "*** Move to:" line found in
// any string nested inside tool_input (depth <= 4).
const APPLY_PATCH_FILE_LINE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/
const APPLY_PATCH_MOVE_LINE = /^\*\*\* Move to: (.+)$/
function collectEditCandidates(toolInput) {
  const candidates = []
  if (!toolInput || typeof toolInput !== 'object') return candidates
  for (const key of ['file_path', 'path', 'notebook_path']) {
    if (typeof toolInput[key] === 'string' && toolInput[key]) candidates.push(toolInput[key])
  }
  const scan = (value, depth) => {
    if (typeof value === 'string') {
      for (const raw of value.split('\n')) {
        const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
        const found = APPLY_PATCH_FILE_LINE.exec(line) || APPLY_PATCH_MOVE_LINE.exec(line)
        if (found && found[1].trim()) candidates.push(found[1].trim())
      }
      return
    }
    if (value === null || typeof value !== 'object' || depth >= 4) return
    for (const child of Array.isArray(value) ? value : Object.values(value)) scan(child, depth + 1)
  }
  scan(toolInput, 0)
  return candidates
}

// --- checkpoint commands ----------------------------------------------------------
// A command is a checkpoint when its command word (not any text inside quotes, heredocs or
// comments) is one of the listed commands, however it is wrapped: after ; && || | newline, in
// ( ) { } $( ) `…`, behind if/then/do/time/sudo/env/timeout/nohup, VAR=value, bash|sh -c "…" or
// bash <script>, and with git's or gh's global options in between (git -C dir push, gh -R o/r pr merge).
function shellCommands(src) {
  const out = []
  let pos = 0
  const pending = []
  const readHeredocs = () => {
    for (const delimiter of pending.splice(0)) {
      while (pos < src.length) {
        const end = src.indexOf('\n', pos)
        const line = src.slice(pos, end < 0 ? src.length : end)
        pos = end < 0 ? src.length : end + 1
        if (line.trim() === delimiter) break
      }
    }
  }
  function list(stop) {
    let words = []
    let word = null
    let depth = 0
    const endWord = () => { if (word !== null) { words.push(word); word = null } }
    const endCommand = () => { endWord(); if (words.length > 0) out.push(words); words = [] }
    const nested = (closer) => { list(closer); word = (word ?? '') + '\0' }
    while (pos < src.length) {
      const ch = src[pos]
      const next = src[pos + 1]
      if (stop === ')' && ch === ')' && depth === 0) { pos++; endCommand(); return }
      if (stop === '`' && ch === '`') { pos++; endCommand(); return }
      if (ch === '\\') {
        if (next === '\n') pos += 2
        else if (next !== undefined) { word = (word ?? '') + next; pos += 2 } else pos++
      } else if (ch === "'") {
        const end = src.indexOf("'", pos + 1)
        const close = end < 0 ? src.length : end
        word = (word ?? '') + src.slice(pos + 1, close)
        pos = close + 1
      } else if (ch === '"') {
        pos++
        word = word ?? ''
        while (pos < src.length && src[pos] !== '"') {
          const c = src[pos]
          if (c === '\\' && pos + 1 < src.length) { word += src[pos + 1]; pos += 2 }
          else if (c === '$' && src[pos + 1] === '(') { pos += 2; nested(')') }
          else if (c === '`') { pos++; nested('`') }
          else { word += c; pos++ }
        }
        pos++
      } else if (ch === '$' && next === '(') { pos += 2; nested(')') }
      else if (ch === '`') { pos++; nested('`') }
      else if (ch === '#' && word === null) { while (pos < src.length && src[pos] !== '\n') pos++ }
      else if (ch === ' ' || ch === '\t' || ch === '\r') { endWord(); pos++ }
      else if (ch === '\n') { endCommand(); pos++; readHeredocs() }
      else if (ch === ';' || ch === '|') { endCommand(); pos++ }
      else if (ch === '&' && next === '&') { endCommand(); pos += 2 }
      else if (ch === '&') {
        if (src[pos - 1] === '>' || src[pos - 1] === '<' || next === '>') { word = (word ?? '') + ch; pos++ } else { endCommand(); pos++ }
      } else if (ch === '(') { endCommand(); depth++; pos++ }
      else if (ch === ')') { endCommand(); if (depth > 0) depth--; pos++ }
      else if (ch === '<' && next === '<' && src[pos + 2] !== '<') {
        endWord()
        pos += 2
        if (src[pos] === '-') pos++
        while (src[pos] === ' ' || src[pos] === '\t') pos++
        const quote = src[pos] === '"' || src[pos] === "'" ? src[pos] : null
        if (quote) pos++
        const start = pos
        while (pos < src.length && (quote ? src[pos] !== quote : !/[\s;|&()<>]/.test(src[pos]))) pos++
        pending.push(src.slice(start, pos))
        if (quote) pos++
      } else { word = (word ?? '') + ch; pos++ }
    }
    endCommand()
  }
  list(null)
  return out
}

const KEYWORD_PREFIX = new Set(['!', '{', '}', 'if', 'then', 'else', 'elif', 'while', 'until', 'do', 'time', 'command', 'builtin', 'exec', 'nohup'])
// wrappers that run the next command; the options listed take a value
const WRAPPER_OPTIONS = Object.freeze({ sudo: ['-u', '-g', '-h', '-p', '-C', '-D', '-R', '-T', '-U'], env: ['-u', '-C', '-S'], nice: ['-n'], timeout: ['-s', '-k'] })
const GLOBAL_OPTIONS = Object.freeze({ git: ['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--super-prefix', '--config-env'], gh: ['-R', '--repo'] })
const INTERPRETERS = new Set(['bash', 'sh', 'zsh', 'dash'])
const baseName = (word) => word.slice(word.lastIndexOf('/') + 1)

function skipOptions(table, words, at) {
  const withValue = table || []
  while (at < words.length && words[at].startsWith('-')) at += withValue.includes(words[at]) ? 2 : 1
  return at
}

function commandStart(words) {
  let at = 0
  while (at < words.length) {
    const word = words[at]
    const wrapper = WRAPPER_OPTIONS[baseName(word)]
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word) || KEYWORD_PREFIX.has(word)) at++
    else if (wrapper) {
      at = skipOptions(wrapper, words, at + 1)
      if (baseName(word) === 'timeout' && at < words.length) at++
    } else break
  }
  return at
}

function matchWords(words, entries, depth = 0) {
  const at = commandStart(words)
  const first = words[at]
  if (first === undefined) return null
  const base = baseName(first)
  if (INTERPRETERS.has(base)) {
    if (depth >= 3) return null
    let i = at + 1
    while (i < words.length && words[i].startsWith('-')) {
      if (/^-[A-Za-z]*c[A-Za-z]*$/.test(words[i]) && words[i + 1] !== undefined) return matchCommands(shellCommands(words[i + 1]), entries, depth + 1)
      i++
    }
    return words[i] === undefined ? null : matchWords(words.slice(i), entries, depth + 1)
  }
  for (const entry of entries) {
    const want = entry.split(/\s+/)
    if (first !== want[0] && (want[0].includes('/') || base !== want[0])) continue
    let i = at + 1
    let all = true
    for (let k = 1; k < want.length && all; k++) {
      i = skipOptions(GLOBAL_OPTIONS[want[0]], words, i)
      all = words[i] === want[k]
      i++
    }
    if (all) return entry
  }
  return null
}

function matchCommands(commands, entries, depth = 0) {
  for (const words of commands) {
    const hit = matchWords(words, entries, depth)
    if (hit !== null) return hit
  }
  return null
}

function shellCommandsOf(toolInput) {
  if (!toolInput || typeof toolInput !== 'object') return null
  // Claude Code and Codex both send the shell command as the string tool_input.command.
  return typeof toolInput.command === 'string' ? shellCommands(toolInput.command) : null
}

// Only a repository that has opted in can list its own checkpoint commands; find its config by
// walking up (no git) and read it only when the command is not already a default checkpoint.
function configuredCheckpoints(startDir, key = 'checkpoints') {
  let dir = path.resolve(startDir)
  for (;;) {
    const file = path.join(dir, CONFIG_FILE)
    if (fs.existsSync(file)) {
      try {
        const list = JSON.parse(fs.readFileSync(file, 'utf8'))?.[key]?.commands
        return Array.isArray(list) && list.every((x) => typeof x === 'string' && x.trim()) ? list.map((x) => x.trim()) : null
      } catch { return null }
    }
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

// The reminder right after a checkpoint command, or null. Config trouble is already reported by
// session-start and turn; a shell call stays silent about it.
function mayMatch(commands, cwd, defaults, key) {
  if (matchCommands(commands, defaults) !== null) return true
  const custom = configuredCheckpoints(cwd, key)
  return custom !== null && matchCommands(commands, custom) !== null
}

// The text a worker launch hands over: the command line itself and every file it names (a brief or card).
function briefText(command, commands, cwd) {
  const parts = [String(command ?? '')]
  const seen = new Set()
  for (const words of commands) {
    for (const word of words) {
      const value = word.startsWith('--') && word.includes('=') ? word.slice(word.indexOf('=') + 1) : word.replace(/^@/, '')
      if (!value || value.startsWith('-') || value.length > 4096) continue
      const abs = path.resolve(cwd, value)
      if (seen.has(abs)) continue
      seen.add(abs)
      try {
        const stat = fs.statSync(abs)
        if (stat.isFile() && stat.size <= BRIEF_FILE_LIMIT) parts.push(fs.readFileSync(abs, 'utf8'))
      } catch { /* not a file */ }
    }
  }
  return parts.join('\n')
}

function missingInBrief(ctx, input, commands, cwd) {
  if (!ctx.injectParsed) return []
  return missingDirections(directionItems(directionBody(ctx.injectParsed)), briefText(input?.tool_input?.command, commands, cwd))
}

function checkpointText({ input, env, commands }) {
  try {
    const cwd = startDirFromInput(input)
    if (!mayMatch(commands, cwd, DEFAULT_CHECKPOINT_COMMANDS, 'checkpoints') && !mayMatch(commands, cwd, DEFAULT_DISPATCH_COMMANDS, 'dispatch')) return null
    // a possible checkpoint: only now ask git
    const settings = loadWorkContextConfig({ repoRoot: cwd, env })
    if (!settings.enabled || !settings.plans) return null
    const hit = matchCommands(commands, settings.checkpointCommands)
    const launch = matchCommands(commands, settings.dispatchCommands)
    if (!hit && !launch) return null
    const ctx = loadContext({ startDir: cwd, env })
    if (!ctx.plan.planRel) return null
    const out = []
    if (hit) {
      out.push(ctx.statusParsed && ctx.statusParsed.errors.length === 0 && ctx.statusParsed.format === 'new'
        ? `WORK_CONTEXT checkpoint · ${hit} 직후 — 점검 질문에 한 줄로 답했는가(PR 본문). plan.md 의 지금 줄이 지금과 맞는가`
        : `WORK_CONTEXT checkpoint · ${hit} 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문). status.md 머리의 지금 단계·다음 한 가지가 지금과 맞는가`)
      out.push(checklistText())
    }
    if (launch) {
      const missing = missingInBrief(ctx, input, commands, cwd)
      if (missing.length > 0) out.push(`WORK_CONTEXT_WARN: 띄운 일꾼의 지시서에 방향 ${missing.length}줄이 없다 — ${missing.map((item) => item.line).join(' / ')}. 일꾼에게 방향을 메시지로 보내고 카드에도 옮긴다`)
    }
    const direction = directionLines(ctx)
    if (direction.length > 0) out.push(columnText(DIRECTION_ASK, direction))
    return out.length > 0 ? out.join('\n') : null
  } catch { return null }
}

// Before a worker launch (Claude Code): a brief that leaves out the plan folder's 방향 lines is denied.
// No 방향 column, no plan folder, a launch this repository does not list, or any failure lets it through.
function runPreDispatch({ input, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  try {
    if (isChecker(env)) return 0
    const commands = shellCommandsOf(input && input.tool_input)
    if (!commands) return 0
    const cwd = startDirFromInput(input)
    if (!mayMatch(commands, cwd, DEFAULT_DISPATCH_COMMANDS, 'dispatch')) return 0
    const settings = loadWorkContextConfig({ repoRoot: cwd, env })
    if (!settings.enabled || !settings.plans || !matchCommands(commands, settings.dispatchCommands)) return 0
    const ctx = loadContext({ startDir: cwd, env })
    if (!ctx.enabled || !ctx.plan.planRel) return 0
    const missing = missingInBrief(ctx, input, commands, cwd)
    if (missing.length === 0) return 0
    const reason = `일꾼 지시서에 계획 폴더(${ctx.plan.planRel})의 방향 ${missing.length}줄이 없다 — ${missing.map((item) => item.line).join(' / ')}. ${DIRECTION_HOW}. 지시서 파일은 명령에 경로로 넘긴다`
    writeStdout(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } })}\n`)
  } catch { /* a hook failure never blocks a launch */ }
  return 0
}

// An edit of the plan folder's own files: the columns this session has not been shown, or null.
function planEditText({ input, candidates, env, maxEnvelopeBytes, splitMemory }) {
  const ctx = loadContext({ startDir: startDirFromInput(input), env })
  if (!ctx.enabled || !ctx.plan.planRel) return { ctx, text: null }
  const touches = candidates.some((filePath) => [ctx.injectAbs, ctx.statusAbs, ctx.planMdAbs].some((target) => target && sameFile(ctx.root, filePath, target)))
  if (!touches) return { ctx, text: null }
  const sessionId = sessionIdOf(input)
  const file = sessionId ? recordPath(sessionId, ctx.root, env) : null
  const delta = planDelta(ctx, file ? readRecord(file) : null, { maxEnvelopeBytes, splitMemory })
  if (delta && file) writeFullRecord(file, input, ctx)
  return { ctx, text: delta ? delta.text : null }
}

// After every tool call. A plan-file edit re-injects what changed, a checkpoint command reminds, and
// findings not injected yet go out. A call that is none of these ends after two stats of the check files.
function runPostEdit({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false } = {}) {
  const parts = []
  let root = null
  let dir = null
  try {
    // A call that edits files (apply_patch text in any shape) is an edit, whatever else it looks like.
    const candidates = collectEditCandidates(input?.tool_input)
    // Read, Grep and the like carry file paths too: only a path named like a plan file is worth a git call
    const planNamed = candidates.some((candidate) => [STATUS_FILE, INJECT_FILE, PLAN_FILE].includes(path.basename(candidate)))
    if (candidates.length === 0) {
      const commands = shellCommandsOf(input?.tool_input)
      if (commands) parts.push(checkpointText({ input, env, commands }))
    } else if (planNamed) {
      const { ctx, text } = planEditText({ input, candidates, env, maxEnvelopeBytes, splitMemory })
      root = ctx.enabled ? ctx.root : null
      parts.push(text)
      if (!isChecker(env)) parts.push(closedWithoutReviewText(candidates, startDirFromInput(input)))
    }
  } catch (error) { parts.push(failText(error, root)) }
  try {
    if (!isChecker(env)) {
      const walked = gitDirByWalk(startDirFromInput(input))
      const candidate = walked ? path.join(walked, STATE_DIR) : null
      parts.push(checkerStaleText(candidate))
      // only an opted-in checkout gets findings; the config is read once there is something to deliver
      if (candidate && findingsMayBeNew(candidate) && loadWorkContextConfig({ repoRoot: startDirFromInput(input), env }).enabled) dir = candidate
    }
  } catch { dir = null }
  const text = withFindings(parts, { dir, env, maxEnvelopeBytes, eventName: 'PostToolUse' })
  if (text) writeStdout(hookJson('PostToolUse', text))
  return 0
}

// --- enforcement: a completion review before 끝남, and a check session that stopped checking ---------
// Only a worktree with a check session attached (checker.json or checker.lock in <git-dir>/work-context/).
// The check session writes checker.json at the end of each check; a review is a findings.jsonl line of
// kind review whose review.rev is the plan revision (plan.md '개정:' line) and whose verdict is pass.
const CHECKER_FILE = 'checker.json'
const CHECKER_LOCK = 'checker.lock'
const CHECKER_WARNED_FILE = 'checker-warned.json'
const CHECKER_STALE_MS = 60 * 60 * 1000
const DONE_LINE = /^상태:\s*끝남/m

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

const checkerAttached = (dir) => Boolean(dir) && (fs.existsSync(path.join(dir, CHECKER_FILE)) || fs.existsSync(path.join(dir, CHECKER_LOCK)))

// The revision on plan.md beside status.md: a string, null when plan.md has no '개정:' line, undefined
// when there is no plan.md (then the file is no plan folder's status).
function planRevisionBeside(statusFile) {
  let text
  try { text = fs.readFileSync(path.join(path.dirname(statusFile), PLAN_FILE), 'utf8') } catch { return undefined }
  const found = /^개정:\s*([^\s·]+)/m.exec(text)
  return found ? found[1] : null
}

function lastReview(dir, rev) {
  let found = null
  let text = ''
  try { text = fs.readFileSync(path.join(dir, FINDINGS_FILE), 'utf8') } catch { return null }
  for (const line of text.split('\n')) {
    let item
    try { item = JSON.parse(line) } catch { continue }
    if (!item || item.kind !== 'review' || !item.review) continue
    if (rev === null || String(item.review.rev) === String(rev)) found = { id: item.id, verdict: item.review.verdict, rev: item.review.rev }
  }
  return found
}

// Why closing is not allowed yet, or null (review passed, or no check session attached, or no plan folder).
function closeBlocker(dir, statusFile) {
  if (!checkerAttached(dir)) return null
  const rev = planRevisionBeside(statusFile)
  if (rev === undefined) return null
  const review = lastReview(dir, rev)
  if (review && review.verdict === 'pass') return null
  const label = rev === null ? '계획' : `개정 ${rev}`
  return review ? `${label} 의 마지막 완료 검토 ${review.id} 가 불통과` : `${label} 의 완료 검토 통과가 없다`
}

function editedText(toolInput, current) {
  if (typeof toolInput.content === 'string') return toolInput.content
  let text = current
  for (const change of Array.isArray(toolInput.edits) ? toolInput.edits : [toolInput]) {
    if (!change || typeof change.old_string !== 'string' || typeof change.new_string !== 'string') continue
    text = change.replace_all ? text.split(change.old_string).join(change.new_string) : text.replace(change.old_string, () => change.new_string)
  }
  return text
}

const CLOSE_HOW = '점검 세션에 그 개정의 완료 검토를 요청하고, watchdog 의 `check-session.mjs reviews --rev <개정>` 이 통과를 낼 때 끝남으로 바꾼다'

// Before an Edit/Write/MultiEdit of a plan folder's status.md: an edit that turns 상태 into 끝남 without a
// passing completion review is denied. Anything else, and any failure here, lets the edit through.
function runPreEdit({ input, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  try {
    if (isChecker(env)) return 0
    const toolInput = input && input.tool_input
    const target = toolInput && typeof toolInput.file_path === 'string' ? toolInput.file_path : null
    if (!target || path.basename(target) !== STATUS_FILE) return 0
    const abs = path.resolve(startDirFromInput(input), target)
    let current = ''
    try { current = fs.readFileSync(abs, 'utf8') } catch { current = '' }
    if (DONE_LINE.test(current) || !DONE_LINE.test(editedText(toolInput, current))) return 0
    const walked = gitDirByWalk(path.dirname(abs))
    const reason = closeBlocker(walked ? path.join(walked, STATE_DIR) : null, abs)
    if (!reason) return 0
    writeStdout(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `상태를 끝남으로 바꾸기 전에 점검 세션의 완료 검토 통과가 필요하다 — ${reason}. ${CLOSE_HOW}.` } })}\n`)
  } catch { /* a hook failure never blocks an edit */ }
  return 0
}

// After an edit (hosts that cannot deny one): the status file now says 끝남 without a passing review.
function closedWithoutReviewText(candidates, startDir) {
  for (const candidate of candidates) {
    if (path.basename(candidate) !== STATUS_FILE) continue
    const abs = path.resolve(startDir, candidate)
    let text = ''
    try { text = fs.readFileSync(abs, 'utf8') } catch { continue }
    if (!DONE_LINE.test(text)) continue
    const walked = gitDirByWalk(path.dirname(abs))
    const reason = closeBlocker(walked ? path.join(walked, STATE_DIR) : null, abs)
    if (reason) return `WORK_CONTEXT_WARN: 완료 검토 통과 없이 상태를 끝남으로 바꿨다 — ${reason}. 상태를 되돌리고 ${CLOSE_HOW}.`
  }
  return null
}

// A check session attached here that has not finished a check for over an hour, and none is running:
// said once, then again an hour later while it holds.
function checkerStaleText(dir, now = Date.now()) {
  if (!dir) return null
  const checker = readJsonSafe(path.join(dir, CHECKER_FILE))
  const at = checker ? Date.parse(checker.at) : NaN
  if (!Number.isFinite(at) || now - at <= CHECKER_STALE_MS) return null
  const lock = readJsonSafe(path.join(dir, CHECKER_LOCK))
  const lockAt = lock ? Date.parse(lock.at) : NaN
  if (Number.isFinite(lockAt) && now - lockAt <= CHECKER_STALE_MS) return null
  const warned = readJsonSafe(path.join(dir, CHECKER_WARNED_FILE))
  if (warned && warned.checker_at === checker.at && now - Date.parse(warned.at) < CHECKER_STALE_MS) return null
  try { writeJsonFile(path.join(dir, CHECKER_WARNED_FILE), { checker_at: checker.at, at: new Date(now).toISOString() }) } catch { /* said again next time */ }
  return `WORK_CONTEXT_WARN: 점검 세션이 ${Math.round((now - at) / 60000)}분째 점검을 끝내지 않았다(마지막 ${checker.at}) — 점검 세션이 살아 있는지 보고, 닫혔으면 같은 worktree 에 WORK_CONTEXT_ROLE=checker 로 다시 띄운다.`
}

function runRender({ mode = 'full', cwd = null, env = process.env, writeStdout = (value) => process.stdout.write(value), writeStderr = (value) => process.stderr.write(value) } = {}) {
  if (mode !== 'full' && mode !== 'short') { writeStderr('usage: work-context render --mode full|short --cwd <dir>\n'); return 0 }
  let root = null
  try {
    const ctx = loadContext({ startDir: cwd || process.cwd(), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    // short: what a turn repeats (the warnings), without findings or records
    const text = mode === 'full' ? buildFullText(ctx) : warningText(ctx)
    // the injected text may fold the shape warnings into one line; render lists them all
    const all = mode === 'full' && ctx.shapeGrouped ? `\n\n꼴 경고 전부(주입에는 한 줄로 묶여 들어간다):\n${structureWarnings(ctx).map((item) => item.text).join('\n')}` : ''
    writeStdout(`${text}${all}\n`)
  } catch (error) { writeStdout(`${failText(error, root)}\n`) }
  return 0
}

function runCheckMemory({ project = null, env = process.env, writeStdout = (value) => process.stdout.write(value), writeStderr = (value) => process.stderr.write(value) } = {}) {
  try {
    const report = inspectMemoryIndex({ repoRoot: project || process.cwd(), env })
    writeStdout(`${JSON.stringify(report)}\n`)
    return report.ok ? 0 : 1
  } catch (error) {
    writeStderr(`check-memory: ${error.message}\n`)
    return 1
  }
}

function readHookInput(input) {
  if (input !== undefined) return input
  let raw = ''
  try {
    raw = process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8')
  } catch { raw = '' }
  return JSON.parse(raw || '{}')
}

function runCli({ argv = process.argv.slice(2), env = process.env, input, writeStdout, writeStderr, maxEnvelopeBytes = null } = {}) {
  const out = writeStdout || ((value) => process.stdout.write(value))
  const err = writeStderr || ((value) => process.stderr.write(value))
  const command = argv[0]
  const usage = 'usage: work-context <session-start|turn|post-edit|pre-edit|pre-dispatch|session-start-memory|turn-memory|render|check-memory> [--split-memory] [--host claude|codex|muse] [--mode full|short] [--cwd <dir>] [--project <dir>]\n'
  const MEMORY_EVENTS = { 'session-start-memory': 'SessionStart', 'turn-memory': 'UserPromptSubmit' }
  try {
    if (command === 'render') {
      let mode = 'full'
      let cwd = null
      for (let i = 1; i < argv.length; i++) {
        if (argv[i] === '--mode' && argv[i + 1]) mode = argv[++i]
        else if (argv[i] === '--cwd' && argv[i + 1]) cwd = argv[++i]
        else if (argv[i].startsWith('--mode=')) mode = argv[i].slice('--mode='.length)
        else if (argv[i].startsWith('--cwd=')) cwd = argv[i].slice('--cwd='.length)
        else throw new Error(`invalid argument ${argv[i]}`)
      }
      return runRender({ mode, cwd, env, writeStdout: out, writeStderr: err })
    }
    if (command === 'check-memory') {
      let project = null
      for (let i = 1; i < argv.length; i++) {
        if (argv[i] === '--project' && argv[i + 1]) project = argv[++i]
        else if (argv[i].startsWith('--project=')) project = argv[i].slice('--project='.length)
        else throw new Error(`invalid argument ${argv[i]}`)
      }
      return runCheckMemory({ project, env, writeStdout: out, writeStderr: err })
    }
    if (command === 'pre-dispatch') {
      let payload = null
      try { payload = readHookInput(input) } catch { return 0 }
      return runPreDispatch({ input: payload, env, writeStdout: out })
    }
    if (command === 'pre-edit') {
      let payload = null
      try { payload = readHookInput(input) } catch { return 0 }
      return runPreEdit({ input: payload, env, writeStdout: out })
    }
    if (command === 'session-start' || command === 'turn' || command === 'post-edit' || MEMORY_EVENTS[command]) {
      const payload = readHookInput(input)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('hook input must be an object')
      if (MEMORY_EVENTS[command]) return runMemory({ input: payload, event: MEMORY_EVENTS[command], env, writeStdout: out })
      const splitMemory = argv.slice(1).includes('--split-memory')
      const hostAt = argv.indexOf('--host')
      const host = hostAt > 0 && argv[hostAt + 1] ? argv[hostAt + 1] : null
      if (command === 'session-start') return runSessionStart({ input: payload, env, writeStdout: out, maxEnvelopeBytes, splitMemory, host })
      if (command === 'turn') return runTurn({ input: payload, env, writeStdout: out, maxEnvelopeBytes, splitMemory })
      return runPostEdit({ input: payload, env, writeStdout: out, maxEnvelopeBytes, splitMemory })
    }
    err(usage)
    return 0
  } catch (error) {
    if (command === 'render') { out(`${failText(error)}\n`); return 0 }
    if (command === 'session-start') { out(hookJson('SessionStart', failText(error))); return 0 }
    if (command === 'turn') { out(hookJson('UserPromptSubmit', failText(error))); return 0 }
    if (command === 'post-edit') { out(hookJson('PostToolUse', failText(error))); return 0 }
    if (MEMORY_EVENTS[command]) { out(hookJson(MEMORY_EVENTS[command], failText(error))); return 0 }
    if (command === 'check-memory') { err(usage); return 2 }
    err(usage)
    return 0
  }
}

module.exports = { MAX_FULL_CHARS, HARD_FULL_CHARS, DEFAULT_CHECKPOINT_COMMANDS, checklistText, STATUS_FIELDS, INJECT_SECTIONS, loadWorkContextConfig, parseStatusHead, parseInject, parseIntentFile, idLabel, loadIntentLedger, loadMemoryIndex, inspectMemoryIndex, resolveActivePlan, loadContext, buildFullText, buildMemoryText, warningText, parsePlan, gitDirByWalk, fingerprintOf, recordDirectory, recordPath, readRecord, runSessionStart, runMemory, runTurn, runPostEdit, runRender, runCheckMemory, runPreEdit, runPreDispatch, directionItems, missingDirections, DEFAULT_DISPATCH_COMMANDS, runCli }
if (require.main === module) process.exitCode = runCli()
