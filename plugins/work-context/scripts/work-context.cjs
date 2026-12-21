#!/usr/bin/env node
'use strict'
/*
 * work-context — at session start (compact included) say which work this checkout is on, its 지금 line,
 * the files to read first, and which operating-decision file goes with which kind of work. The bodies
 * stay in the files: nothing here repeats a goal, a directive, a rule title or the memory index.
 *
 * Plan folder: <plans.directory>/<slug>/ holding plan.md (head, 지금, 지시, 과업) and spec.md (목표, 방향,
 * 범위, 합격 조건, 결정). Folders written before that shape hold status.md (the head) and inject.md
 * (목표, 방향, 지시) as well and keep working until they end. Opt-in config `.work-context.json` at the
 * checkout root. Git queries, path confinement, intent parsing and memory index resolution below are
 * local copies of the project-context implementations (never require() across plugins).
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
const PLAN_FILE = 'plan.md'
const SPEC_FILE = 'spec.md'
const PLAN_FILES = Object.freeze([PLAN_FILE, SPEC_FILE, STATUS_FILE, INJECT_FILE])
// One additionalContext string: Claude Code keeps 10,000 characters, Muse 16,000 bytes of hook stdout.
// The session-start text is far below both; the ceiling matters for check findings.
const HARD_FULL_CHARS = 9800
const CUT_NOTE_RESERVE = 100
const RECORD_VERSION = 4
const MAX_BROKEN_PLANS = 8
const MAX_OPEN_PLANS = 8
const NOW_SHOWN_LIMIT = 200
const DIRECTIVE_LINE_LIMIT = 150
const DIRECTIVE_SECTION_LIMIT = 1500
const HEAD_FIELD_LIMIT = 150
const PLAN_ROW_LIMIT = 300
const WARN_NAME_COUNT = 3

// Two head shapes. The new head is four lines and leaves progress to plan.md (its 지금 line and task
// table); the old head is six lines and carries the stage itself. Folders in either shape keep working.
const STATUS_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '지금 단계', '다음 한 가지', '브랜치', '상태'])
const NEW_STATUS_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '상태', '브랜치'])
const OLD_ONLY_FIELDS = Object.freeze(['지금 단계', '다음 한 가지'])
const CHECK_FIELD = '점검'
const PLAN_LINK_FIELD = '계획'
const STATUS_VALUES = Object.freeze(['진행', '멈춤', '끝남'])
const STATUS_DONE = '끝남'
// What the result must and must not look like, in the user's words (spec.md, or inject.md in an older
// folder). Only the user changes it, and a worker brief launched without it is denied (hosts that cannot
// deny get a warning after the launch).
const DIRECTION_SECTION = '방향'
const DIRECTIVE_SECTION = '지시'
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
  keys(config, ['schema_version', 'plans', 'memory', 'intent', 'dispatch'], 'config')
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
  let dispatchCommands = [...DEFAULT_DISPATCH_COMMANDS]
  if (config.dispatch !== undefined) {
    keys(config.dispatch, ['commands'], 'dispatch')
    const list = config.dispatch.commands
    if (!Array.isArray(list) || list.some((x) => typeof x !== 'string' || !x.trim())) throw new Error('dispatch.commands must be an array of non-empty strings')
    dispatchCommands = list.map((x) => x.trim())
  }
  return { enabled: true, repoRoot: root, configPath, plans: config.plans, memory: config.memory, intent: config.intent, dispatchCommands }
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

// The text under '## <name>', without its blank edges; null when the file has no such section.
function sectionBody(text, name) {
  if (typeof text !== 'string') return null
  const lines = text.split('\n')
  const at = lines.findIndex((line) => line.trim() === `## ${name}`)
  if (at < 0) return null
  let end = lines.findIndex((line, i) => i > at && line.startsWith('## '))
  if (end < 0) end = lines.length
  return lines.slice(at + 1, end).join('\n').trim()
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
    areas.push({ file: rel, description: parsed.description })
  }
  const byId = new Map()
  for (const entry of entries) {
    if (byId.has(entry.id)) errors.push(`${entry.file}:${entry.line} ID ${entry.id} 가 ${byId.get(entry.id).file} 와 겹친다`)
    else byId.set(entry.id, entry)
  }
  return { entries, errors, areas }
}

// --- memory index check ---------------------------------------------------------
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
const NO_PLAN = Object.freeze({ planRel: null, planAbs: null, headFile: null, via: 'none', others: Object.freeze([]) })

// The file that carries a folder's head: status.md in a folder written before the two-file shape, plan.md
// in every other one.
function headFileOf(planAbs) {
  return fs.existsSync(path.join(planAbs, STATUS_FILE)) ? STATUS_FILE : PLAN_FILE
}

const byNewest = (a, b) => (b.mtimeMs - a.mtimeMs) || (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0)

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
    let headFile
    let headAbs
    let text
    let mtimeMs
    try {
      headFile = headFileOf(confined(root, rel, 'plan folder'))
      headAbs = confined(root, `${rel}/${headFile}`, 'plan head')
      const stat = fs.statSync(headAbs)
      if (!stat.isFile()) continue
      mtimeMs = stat.mtimeMs
      text = fs.readFileSync(headAbs, 'utf8')
    } catch { continue }
    const parsed = parseStatusHead(text, `${rel}/${headFile}`)
    if (parsed.errors.length > 0) {
      if (text.split('\n').some((line, i) => i > 0 && line.startsWith(`${STATUS_FIELDS[0]}:`))) broken.push({ rel, error: parsed.errors[0], mtimeMs })
      continue
    }
    found.push({ rel, abs: path.dirname(headAbs), headFile, head: parsed.head, mtimeMs })
  }
  found.sort(byNewest)
  broken.sort(byNewest)
  return { found, broken }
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
    return { planRel: first, planAbs, headFile: headFileOf(planAbs), via: 'pointer', others: [] }
  }
  // 2. scan <plans.directory>/*/ heads for this branch.
  const resolvedBranch = branch ?? currentBranch(root, options)
  const candidates = scanPlanHeads(root, settings.plans.directory).found
    .filter((c) => c.head['브랜치'] === resolvedBranch && c.head['상태'] !== STATUS_DONE)
  if (candidates.length === 0) return { ...NO_PLAN, others: [] }
  const [best, ...rest] = candidates
  return { planRel: best.rel, planAbs: best.abs, headFile: best.headFile, via: candidates.length > 1 ? 'newest' : 'scan', others: rest.map((c) => c.rel) }
}

// --- context --------------------------------------------------------------------
function loadContext({ startDir = process.cwd(), env = process.env, ...options } = {}) {
  const settings = loadWorkContextConfig({ repoRoot: startDir, env, ...options })
  if (!settings.enabled) return { enabled: false, settings }
  const root = settings.repoRoot
  const branch = currentBranch(root, { env, ...options })
  const plan = resolveActivePlan({ config: settings, branch, env, ...options })
  const ctx = { enabled: true, settings, root, branch, plan, files: {}, head: null, headError: null, planParsed: null, direction: null, directives: null }
  if (!plan.planRel) return ctx
  for (const name of PLAN_FILES) {
    const file = { abs: confined(root, `${plan.planRel}/${name}`, 'plan file'), text: null }
    try {
      file.text = fs.readFileSync(file.abs, 'utf8')
    } catch (error) { if (name === plan.headFile) ctx.headError = error.code || error.message }
    ctx.files[name] = file
  }
  const headText = ctx.files[plan.headFile].text
  if (headText !== null) ctx.head = parseStatusHead(headText, `${plan.planRel}/${plan.headFile}`)
  if (ctx.files[PLAN_FILE].text !== null) ctx.planParsed = parsePlan(ctx.files[PLAN_FILE].text)
  // An older folder keeps both columns in inject.md.
  const old = ctx.files[INJECT_FILE].text
  ctx.direction = sectionBody(ctx.files[SPEC_FILE].text, DIRECTION_SECTION) ?? sectionBody(old, DIRECTION_SECTION)
  ctx.directives = sectionBody(ctx.files[PLAN_FILE].text, DIRECTIVE_SECTION) ?? sectionBody(old, DIRECTIVE_SECTION)
  return ctx
}

// --- rendering ------------------------------------------------------------------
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

function clip(text, max) {
  const chars = Array.from(text)
  return chars.length <= max ? text : `${chars.slice(0, max).join('')}…`
}

// What is being done now, one or two lines. An old head carries the stage itself (지금 단계 · 다음 한 가지).
function nowLines(ctx) {
  const now = ctx.planParsed?.now
  if (now) return [clip(now, NOW_SHOWN_LIMIT)]
  if (ctx.head?.format === 'old') return OLD_ONLY_FIELDS.map((field) => `${field}: ${clip(ctx.head.head[field], NOW_SHOWN_LIMIT)}`)
  return [`지금: 적혀 있지 않다 — ${PLAN_FILE} 의 '## 과업' 위에 '지금: <과업 id> — <다음 행동 또는 기다리는 조건>' 한 줄을 적는다`]
}

const memoryIndexRel = (ctx) => `${ctx.settings.memory.directory}/${ctx.settings.memory.index}`
const READ_NOTES = Object.freeze({
  two: [[PLAN_FILE, '지금·지시·과업'], [SPEC_FILE, '목표·방향·범위, 결정은 필요할 때']],
  four: [[INJECT_FILE, '목표·방향·지시'], [PLAN_FILE, '과업'], [SPEC_FILE, '결정이 필요할 때']],
})
// Without this line a session that never opens the skill obeys a standing directive but leaves it unwritten.
function recordLine(ctx) {
  if (!ctx.plan.planRel) return null
  const directives = ctx.plan.headFile === STATUS_FILE ? INJECT_FILE : PLAN_FILE
  return `사용자가 계속 지킬 지시(끝나는 날이 있는 것도)를 주면 그 턴에 ${directives} 지시 칸에, 결정은 ${SPEC_FILE} 에 적는다 — work-context 스킬 4절`
}
const WORKER_LINE = '지시서를 받은 일꾼이면 계획 폴더 대신 지시서를 읽고 그 일만 한다.'

function readFirstLine(ctx) {
  const parts = []
  if (ctx.plan.planRel) {
    const notes = READ_NOTES[ctx.plan.headFile === STATUS_FILE ? 'four' : 'two']
    const files = notes.filter(([name]) => ctx.files[name].text !== null).map(([name, note]) => `${name}(${note})`)
    if (files.length > 0) parts.push(`계획 폴더의 ${files.join(' · ')}`)
  }
  if (ctx.settings.memory) parts.push(`${memoryIndexRel(ctx)}(매번 지킬 것)`)
  return parts.length > 0 ? `먼저 읽는다(대화가 요약된 뒤에도 다시): ${parts.join(', ')}` : null
}

// When to read a file, from its own head: the part of an operating-decision file's 설명 line after the dash,
// and the 읽는 때 line of a memory index that the root index links to. Files that say the same go on one
// line, so one list tells what each kind of work needs.
const READ_WHEN_LINE = /^>?\s*읽는 때:\s*(.+?)\.?\s*$/m
const HEAD_CHARS = 1000

function intentReads(ctx) {
  return loadIntentLedger({ repoRoot: ctx.root, config: ctx.settings }).areas.map((area) => {
    const text = area.description ?? '읽는 때가 적혀 있지 않다'
    const at = text.indexOf(' — ')
    return { when: (at < 0 ? text : text.slice(at + 3)).trim(), file: area.file }
  })
}

function memoryReads(ctx) {
  const { directory, index } = ctx.settings.memory
  const root = fs.readFileSync(confined(ctx.root, `${directory}/${index}`, 'memory.index'), 'utf8')
  const out = []
  for (const found of root.matchAll(/\]\(([^)#\s]+\.md)\)/g)) {
    const rel = path.posix.normalize(`${directory}/${path.posix.dirname(index)}/${found[1]}`)
    let head
    try { head = fs.readFileSync(confined(ctx.root, rel, 'memory link'), 'utf8').slice(0, HEAD_CHARS) } catch { continue }
    const when = READ_WHEN_LINE.exec(head)
    if (when && !out.some((item) => item.file === rel)) out.push({ when: when[1], file: rel })
  }
  return out
}

function readWhenLines(ctx) {
  const failed = []
  const collect = (label, read) => {
    try { return read(ctx) } catch (error) { failed.push(`${label} 를 읽을 수 없다 (${error.message})`); return [] }
  }
  const items = [
    ...(ctx.settings.intent ? collect(`${ctx.settings.intent.directory}/`, intentReads) : []),
    ...(ctx.settings.memory ? collect(memoryIndexRel(ctx), memoryReads) : []),
  ]
  const groups = new Map()
  for (const { when, file } of items) groups.set(when, [...(groups.get(when) ?? []), file])
  return [...failed, ...(groups.size > 0 ? ['이번 일에 맞는 줄의 파일을 시작하기 전에 읽고, 맞지 않는 줄의 파일은 열지 않는다', ...[...groups].map(([when, files]) => `- ${when}: ${files.join(' · ')}`)] : [])]
}

function openPlanLines(ctx) {
  let scan
  try {
    scan = scanPlanHeads(ctx.root, ctx.settings.plans.directory)
  } catch { return [] }
  const out = []
  const open = scan.found.filter((c) => c.head['상태'] !== STATUS_DONE)
  if (open.length > 0) {
    const names = open.slice(0, MAX_OPEN_PLANS).map((c) => `${c.head['작업 id']}(${path.posix.basename(c.rel)})`)
    out.push(`${ctx.settings.plans.directory}/ 에 끝나지 않은 작업 ${open.length}개: ${names.join(' · ')}${open.length > MAX_OPEN_PLANS ? ' 외' : ''}`)
  }
  if (scan.broken.length > 0) out.push('머리를 읽을 수 없는 계획 폴더 — 새로 만들기 전에 그 머리를 고친다:', ...scan.broken.slice(0, MAX_BROKEN_PLANS).map((b) => `- ${b.rel} — ${b.error}`))
  return out
}

function planLines(ctx) {
  const { planRel, headFile, others } = ctx.plan
  if (!planRel) return [`WORK_CONTEXT · 이 브랜치(${ctx.branch})에 맡은 계획 폴더가 없다 — 여러 단계로 이어지는 일이면 work-context 스킬대로 만든다`, ...openPlanLines(ctx)]
  const headRel = `${planRel}/${headFile}`
  if (ctx.head === null) return [`WORK_CONTEXT · ${planRel}/`, `${headRel} 없음${ctx.headError ? ` (${ctx.headError})` : ''}`]
  if (ctx.head.errors.length > 0) return [`WORK_CONTEXT · ${planRel}/`, ...ctx.head.errors]
  const { head } = ctx.head
  const lines = [`WORK_CONTEXT · 작업 ${head['작업 id']} · ${head['상태']} · ${planRel}/`, ...nowLines(ctx)]
  if (others.length > 0) lines.push(`같은 브랜치의 다른 계획 폴더: ${others.join(', ')}`)
  return lines
}

// The whole session-start text: paths and when to read them, never a body.
function buildText(ctx) {
  const blocks = [
    [...planLines(ctx), readFirstLine(ctx), recordLine(ctx), ctx.plan.planRel ? WORKER_LINE : null].filter(Boolean).join('\n'),
    readWhenLines(ctx).join('\n'),
  ].filter(Boolean)
  const text = blocks.join('\n\n')
  return text.length <= HARD_FULL_CHARS ? text : `${Array.from(text).slice(0, HARD_FULL_CHARS - CUT_NOTE_RESERVE).join('')}\n잘림: 나머지는 위 폴더의 파일을 직접 연다`
}

// --- 방향 ---------------------------------------------------------------------------
// One item per '- ' line: '- <rule> — "<user phrase>" · 어기면: <what shows>'. Its key is the rule part with
// spacing and punctuation dropped, so a brief that copies the line matches however it wraps or quotes it.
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
function missingDirections(items, text) {
  if (items.length === 0 || DIRECTION_EXEMPT.test(text)) return []
  const have = normalizeText(text)
  return items.filter((item) => !have.includes(item.key))
}
const DIRECTION_HOW = '방향 칸을 지시서(카드)에 줄째 그대로 옮긴다. 이 일꾼의 일에 걸리지 않으면 지시서에 "방향: 해당 없음 — <까닭>" 한 줄을 적는다'

// Plan folders this folder points at (links like ](../<folder>/...)). Their 방향 lines missing here mean the
// user's direction did not move into the new folder.
const PLAN_LINK = /\]\(\.\.\/([^/)\s]+)\//g
function linkedDirectionGaps(ctx) {
  const dir = ctx.plan.planAbs
  const own = path.basename(dir)
  const names = new Set()
  for (const name of [INJECT_FILE, SPEC_FILE, PLAN_FILE]) {
    if (name === PLAN_FILE && ctx.plan.headFile === STATUS_FILE) continue
    for (const m of (ctx.files[name].text ?? '').matchAll(PLAN_LINK)) if (m[1] !== own) names.add(m[1])
  }
  const mine = normalizeText(ctx.direction ?? '')
  const gaps = []
  for (const name of names) {
    const read = (file) => { try { return fs.readFileSync(path.join(path.dirname(dir), name, file), 'utf8') } catch { return null } }
    const items = directionItems(sectionBody(read(SPEC_FILE), DIRECTION_SECTION) ?? sectionBody(read(INJECT_FILE), DIRECTION_SECTION))
    if (items.length === 0 || mine.includes(normalizeText(name))) continue
    const missing = items.filter((item) => !mine.includes(item.key))
    if (missing.length > 0) gaps.push({ name, missing })
  }
  return gaps
}

// --- plan folder shape ---------------------------------------------------------------
// How the folder is written: over-long lines, text under an old status.md head, a moved head, rows and
// files a finished task left behind. `render` prints them for whoever checks the folder; no hook injects
// them, and nothing blocks.
function localDate(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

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

function filesUnder(dir, rel = '') {
  let entries
  try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }) } catch { return [] }
  return entries.flatMap((entry) => {
    const at = rel ? `${rel}/${entry.name}` : entry.name
    return entry.isDirectory() ? filesUnder(dir, at) : [at]
  }).sort()
}

function shapeWarnings(ctx) {
  const out = []
  if (!ctx.plan.planRel || !ctx.head) return out
  const warn = (text) => out.push(`WORK_CONTEXT_WARN: ${text}`)
  const over = (label, n, max) => { if (n > max) warn(`${label} ${n}자 — 상한 ${max}`) }
  const linesOf = (body) => body.split('\n').filter((line) => line.trim() !== '')
  if (ctx.directives) {
    linesOf(ctx.directives).forEach((line, i) => {
      over(`지시 ${i + 1}번째 줄`, line.length, DIRECTIVE_LINE_LIMIT)
      const ended = /\(끝: (\d{4}-\d{2}-\d{2})\)/.exec(line)
      if (ended && ended[1] < localDate()) warn(`지시 ${i + 1}번째 줄 끝난 날 지남(${ended[1]}) — 걷어 낸다`)
    })
    over('지시 칸', ctx.directives.length, DIRECTIVE_SECTION_LIMIT)
  }
  if (ctx.direction) {
    linesOf(ctx.direction).forEach((line, i) => over(`방향 ${i + 1}번째 줄`, line.length, DIRECTION_LINE_LIMIT))
    over('방향 칸', ctx.direction.length, DIRECTION_SECTION_LIMIT)
  }
  if (ctx.head.errors.length === 0) {
    for (const message of ctx.head.warnings) warn(message)
    if (ctx.head.format === 'old') for (const field of OLD_ONLY_FIELDS) over(field, ctx.head.head[field].length, HEAD_FIELD_LIMIT)
    else if (!ctx.planParsed?.now) warn(`${PLAN_FILE} 에 '지금:' 줄이 없다`)
    else over('지금 줄', ctx.planParsed.now.slice('지금:'.length).trim().length, HEAD_FIELD_LIMIT)
    const { body } = ctx.head
    if (ctx.plan.headFile === STATUS_FILE && body.lines > 0) warn(`${STATUS_FILE} 머리 밑에 본문 ${body.lines}줄(절 제목 ${body.headings} · 표 ${body.tableLines}줄) — 머리만 둔다`)
  }
  const rows = ctx.planParsed ? ctx.planParsed.rows : []
  const long = rows.filter((row) => row.length > PLAN_ROW_LIMIT)
  if (long.length > 0) warn(`과업 표 ${long.length}줄이 ${PLAN_ROW_LIMIT}자를 넘는다 — ${namesOf(long.map((row) => `${row.id} ${row.length}자`))}`)
  for (const gap of linkedDirectionGaps(ctx)) warn(`이 폴더가 가리키는 ${gap.name} 의 방향 ${gap.missing.length}줄이 이 폴더 방향 칸에 없다 — ${namesOf(gap.missing.map((item) => item.line.slice(2, 40)))}. 옮기거나, 이 일에 걸리지 않으면 방향 칸에 "- ${gap.name}: 걸리지 않음 — <까닭>" 을 적는다`)
  if (ctx.plan.headFile === STATUS_FILE) {
    const leftover = rows.filter((row) => row.done && /^[\w.가-힣-]+$/.test(row.id) && fs.existsSync(path.join(ctx.plan.planAbs, 'tasks', `${row.id}.md`)))
    if (leftover.length > 0) warn(`끝난 과업의 카드가 남아 있다 ${leftover.length}개 — ${namesOf(leftover.map((row) => `${row.id}.md`))}`)
    return out
  }
  const done = rows.filter((row) => row.done)
  if (done.length > 0) warn(`끝난 과업 ${done.length}줄이 표에 남아 있다 — ${namesOf(done.map((row) => row.id))}. 줄·반영된 결정·그 과업의 파일을 지우고 '끝난 과업:' 줄에 번호를 적는다`)
  const written = PLAN_FILES.map((name) => ctx.files[name].text ?? '').join('\n')
  const loose = filesUnder(ctx.plan.planAbs).filter((rel) => !PLAN_FILES.includes(rel) && !written.includes(path.posix.basename(rel)))
  if (loose.length > 0) warn(`${PLAN_FILE}·${SPEC_FILE} 가 가리키지 않는 파일 ${loose.length}개 — ${namesOf(loose)}`)
  return out
}

// --- per-session records ------------------------------------------------------------
// What each session has seen of the plan folder: a hash per plan file. A turn says once that a file changed
// since then; a tool call that names the file (an edit, a read, a shell command) counts as having seen it.
const hashOf = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

function planPrints(ctx) {
  if (!ctx.plan.planRel) return {}
  return Object.fromEntries(PLAN_FILES.map((name) => [name, ctx.files[name].text === null ? null : hashOf(ctx.files[name].text)]))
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
    return data && data.version === RECORD_VERSION && data.files && typeof data.files === 'object' ? data : null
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

// A Claude subagent shares its parent's session_id; its own record keeps what it has seen apart from what
// the parent has.
function sessionIdOf(input) {
  if (!input || typeof input.session_id !== 'string' || !input.session_id) return null
  return typeof input.agent_id === 'string' && input.agent_id ? `${input.session_id}:${input.agent_id}` : input.session_id
}

function saveSeen(file, ctx, files) {
  writeRecord(file, { version: RECORD_VERSION, root: ctx.root, plan_folder: ctx.plan.planRel, files, updated_at: new Date().toISOString() })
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

function readJsonSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

// --- check session files ------------------------------------------------------------
// A work session and its check session share <git-dir>/work-context/ (outside git, one per worktree):
//  - session.json   the work session the check session follows, written here: {session_id, transcript_path, host, pid, cwd, at}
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

const SESSION_IDLE_MS = 30 * 60 * 1000
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'fish', 'env'])

// The process of the agent this hook runs for: the nearest ancestor that is no shell. null when ps cannot tell.
function hostPid() {
  let pid = process.ppid
  for (let depth = 0; depth < 5 && pid > 1; depth++) {
    let found
    try {
      found = /^(\d+)\s+(.+)$/.exec(execFileSync('ps', ['-o', 'ppid=,comm=', '-p', String(pid)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 2000 }).trim())
    } catch { return null }
    if (!found) return null
    if (!SHELLS.has(path.basename(found[2]).replace(/^-/, ''))) return pid
    pid = Number(found[1])
  }
  return null
}

function isRunning(pid) {
  try { process.kill(pid, 0); return true } catch (error) { return error.code === 'EPERM' }
}
const hasEnded = (session) => Number.isInteger(session.pid) && !isRunning(session.pid)

// A worker started in this worktree runs the same hooks as the work session that launched it. The recorded
// session keeps the file while its process runs and its transcript was written in the last half hour (it was,
// just now, by the launch); after that, or when /clear replaced it in the same process, a new session takes it.
function keepsSessionFile(kept, input, pid) {
  if (kept.session_id === input.session_id || hasEnded(kept)) return false
  if (input.source === 'clear' && (!Number.isInteger(kept.pid) || kept.pid === pid)) return false
  try { return Date.now() - fs.statSync(kept.transcript_path).mtimeMs <= SESSION_IDLE_MS } catch { return false }
}

// At session start; on a turn (ended: true) only when nothing is recorded or the recorded process has ended.
function writeSessionFile(ctx, input, host, env, { ended = false } = {}) {
  // a subagent shares the session id of the session it serves; the work session's own line stays
  if (isChecker(env) || !input || typeof input.session_id !== 'string' || !input.session_id || input.agent_id) return
  try {
    const file = path.join(absoluteGitDir(ctx.root, { env }), STATE_DIR, SESSION_FILE)
    const read = readJsonSafe(file)
    const kept = read && typeof read.session_id === 'string' ? read : null
    if (ended && kept && (kept.session_id === input.session_id || !hasEnded(kept))) return
    const pid = hostPid()
    if (!ended && kept && keepsSessionFile(kept, input, pid)) return
    writeJsonFile(file, {
      session_id: input.session_id,
      transcript_path: typeof input.transcript_path === 'string' && input.transcript_path ? input.transcript_path : null,
      host: host || 'unknown',
      pid,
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

function stateDirOf(ctx, env) {
  try { return path.join(absoluteGitDir(ctx.root, { env }), STATE_DIR) } catch { return null }
}

function runSessionStart({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), host = null } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const sessionId = sessionIdOf(input)
    if (sessionId) saveSeen(recordPath(sessionId, ctx.root, env), ctx, planPrints(ctx))
    writeSessionFile(ctx, input, host, env)
    writeStdout(hookJson('SessionStart', buildText(ctx)))
  } catch (error) { writeStdout(hookJson('SessionStart', failText(error, root))) }
  return 0
}

// What changed in the plan folder since this session last saw it, as one line, or null. A session with no
// record only gets one written.
function planChangeText(ctx, input, env) {
  const sessionId = sessionIdOf(input)
  if (!sessionId) return null
  const file = recordPath(sessionId, ctx.root, env)
  const before = readRecord(file)
  const now = planPrints(ctx)
  const moved = Boolean(before) && (before.plan_folder ?? null) !== ctx.plan.planRel
  const changed = PLAN_FILES.filter((name) => (before?.files[name] ?? null) !== (now[name] ?? null))
  if (before && !moved && changed.length === 0) return null
  saveSeen(file, ctx, now)
  if (!before || !ctx.plan.planRel) return null
  if (moved) return [...planLines(ctx), readFirstLine(ctx)].filter(Boolean).join('\n')
  const left = changed.filter((name) => now[name])
  return left.length > 0 ? `WORK_CONTEXT · ${ctx.plan.planRel}/ 의 ${left.join(' · ')} 가 이 세션 밖에서 바뀌었다 — 이어 하기 전에 다시 읽는다` : null
}

// A turn says only what this session has not seen: a plan file changed from outside, once, and check
// findings not injected yet. Otherwise nothing.
function runTurn({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, host = null } = {}) {
  let root = null
  try {
    if (isChecker(env)) return 0
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const dir = stateDirOf(ctx, env)
    writeSessionFile(ctx, input, host, env, { ended: true })
    const text = withFindings([planChangeText(ctx, input, env), checkerStaleText(dir)], { dir, env, maxEnvelopeBytes, eventName: 'UserPromptSubmit' })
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

// --- worker launch ----------------------------------------------------------------
// A command is a launch when its command word (not any text inside quotes, heredocs or comments) is one of
// the listed commands, however it is wrapped: after ; && || | newline, in ( ) { } $( ) `…`, behind
// if/then/do/time/sudo/env/timeout/nohup, VAR=value, bash|sh -c "…" or bash <script>.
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

// Only a repository that has opted in can list its own launch commands; find its config by walking up
// (no git) and read it only when the command is not already a default one.
function configuredLaunches(startDir) {
  let dir = path.resolve(startDir)
  for (;;) {
    const file = path.join(dir, CONFIG_FILE)
    if (fs.existsSync(file)) {
      try {
        const list = JSON.parse(fs.readFileSync(file, 'utf8'))?.dispatch?.commands
        return Array.isArray(list) && list.every((x) => typeof x === 'string' && x.trim()) ? list.map((x) => x.trim()) : null
      } catch { return null }
    }
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

function mayLaunch(commands, cwd) {
  if (matchCommands(commands, DEFAULT_DISPATCH_COMMANDS) !== null) return true
  const custom = configuredLaunches(cwd)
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

// The 방향 lines a worker launch leaves out of its brief: {ctx, missing}, or null when the command is no
// launch here, the brief has them all, or anything fails.
function launchGap({ input, env }) {
  try {
    const commands = shellCommandsOf(input?.tool_input)
    if (!commands) return null
    const cwd = startDirFromInput(input)
    if (!mayLaunch(commands, cwd)) return null
    const settings = loadWorkContextConfig({ repoRoot: cwd, env })
    if (!settings.enabled || !settings.plans || !matchCommands(commands, settings.dispatchCommands)) return null
    const ctx = loadContext({ startDir: cwd, env })
    const missing = ctx.plan.planRel ? missingDirections(directionItems(ctx.direction), briefText(input.tool_input.command, commands, cwd)) : []
    return missing.length > 0 ? { ctx, missing } : null
  } catch { return null }
}

const gapLines = (missing) => missing.map((item) => item.line).join(' / ')

// Before a worker launch (Claude Code): a brief that leaves out a 방향 line is denied.
function runPreDispatch({ input, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  if (isChecker(env)) return 0
  const gap = launchGap({ input, env })
  if (!gap) return 0
  const reason = `일꾼 지시서에 계획 폴더(${gap.ctx.plan.planRel})의 방향 ${gap.missing.length}줄이 없다 — ${gapLines(gap.missing)}. ${DIRECTION_HOW}. 지시서 파일은 명령에 경로로 넘긴다`
  writeStdout(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } })}\n`)
  return 0
}

// After a launch, for the hosts that cannot deny one.
function launchedWithoutDirectionText({ input, env }) {
  const gap = launchGap({ input, env })
  return gap ? `WORK_CONTEXT_WARN: 띄운 일꾼의 지시서에 방향 ${gap.missing.length}줄이 없다 — ${gapLines(gap.missing)}. 일꾼에게 방향을 메시지로 보내고 카드에도 옮긴다` : null
}

// A tool call that names a plan file has read or written it: this session has seen that file as it is now.
function noteSeen({ input, env, names }) {
  const sessionId = sessionIdOf(input)
  if (!sessionId) return
  const ctx = loadContext({ startDir: startDirFromInput(input), env })
  if (!ctx.enabled) return
  const file = recordPath(sessionId, ctx.root, env)
  const before = readRecord(file)
  const now = planPrints(ctx)
  const same = Boolean(before) && (before.plan_folder ?? null) === ctx.plan.planRel
  saveSeen(file, ctx, same ? { ...before.files, ...Object.fromEntries(names.map((name) => [name, now[name] ?? null])) } : now)
}

// After every tool call. Editing the plan folder, pushing or opening a PR says nothing. What can go out: a
// warning where the host could not deny (a worker launched without the 방향 lines, a folder closed without a
// review), a check session that stopped, and findings not injected yet. A call that is none of these ends
// after two stats of the check files.
function runPostEdit({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null } = {}) {
  const parts = []
  let dir = null
  try {
    const candidates = collectEditCandidates(input?.tool_input)
    const said = JSON.stringify(input?.tool_input ?? null)
    const names = PLAN_FILES.filter((name) => said.includes(name))
    if (names.length > 0) noteSeen({ input, env, names })
    if (!isChecker(env)) parts.push(candidates.length === 0 ? launchedWithoutDirectionText({ input, env }) : closedWithoutReviewText(candidates, startDirFromInput(input)))
  } catch { /* the next session start or turn reports what is wrong with the config or the folder */ }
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

const checkerAttached = (dir) => Boolean(dir) && (fs.existsSync(path.join(dir, CHECKER_FILE)) || fs.existsSync(path.join(dir, CHECKER_LOCK)))

// The revision on the folder's plan.md: a string, null when plan.md has no '개정:' line, undefined when there
// is no plan.md (then the file is no plan folder's head).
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

// Whether a file is a plan folder's head: its status.md, or in a folder without one its plan.md with a
// `작업 id:` line.
function isHeadFile(abs, text) {
  const name = path.basename(abs)
  return name === STATUS_FILE || (name === PLAN_FILE && headFileOf(path.dirname(abs)) === PLAN_FILE && /^작업 id:/m.test(text))
}

const CLOSE_HOW = '점검 세션에 그 개정의 완료 검토를 요청하고, watchdog 의 `check-session.mjs reviews --rev <개정>` 이 통과를 낼 때 끝남으로 바꾼다'

// Before an Edit/Write/MultiEdit of a plan folder's head: an edit that turns 상태 into 끝남 without a
// passing completion review is denied. Anything else, and any failure here, lets the edit through.
function runPreEdit({ input, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  try {
    if (isChecker(env)) return 0
    const toolInput = input && input.tool_input
    const target = toolInput && typeof toolInput.file_path === 'string' ? toolInput.file_path : null
    if (!target || ![STATUS_FILE, PLAN_FILE].includes(path.basename(target))) return 0
    const abs = path.resolve(startDirFromInput(input), target)
    let current = ''
    try { current = fs.readFileSync(abs, 'utf8') } catch { current = '' }
    const edited = editedText(toolInput, current)
    if (DONE_LINE.test(current) || !DONE_LINE.test(edited) || !isHeadFile(abs, edited)) return 0
    const walked = gitDirByWalk(path.dirname(abs))
    const reason = closeBlocker(walked ? path.join(walked, STATE_DIR) : null, abs)
    if (!reason) return 0
    writeStdout(`${JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `상태를 끝남으로 바꾸기 전에 점검 세션의 완료 검토 통과가 필요하다 — ${reason}. ${CLOSE_HOW}.` } })}\n`)
  } catch { /* a hook failure never blocks an edit */ }
  return 0
}

// After an edit (hosts that cannot deny one): the head now says 끝남 without a passing review.
function closedWithoutReviewText(candidates, startDir) {
  for (const candidate of candidates) {
    if (![STATUS_FILE, PLAN_FILE].includes(path.basename(candidate))) continue
    const abs = path.resolve(startDir, candidate)
    let text = ''
    try { text = fs.readFileSync(abs, 'utf8') } catch { continue }
    if (!DONE_LINE.test(text) || !isHeadFile(abs, text)) continue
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

// `render` prints the session-start text; `check-plan` what is off about how the folder is written.
function runPrint({ command, cwd = null, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: cwd || process.cwd(), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    if (command === 'render') { writeStdout(`${buildText(ctx)}\n`); return 0 }
    const problems = [...(ctx.head?.errors ?? []), ...shapeWarnings(ctx)]
    writeStdout(`${problems.length > 0 ? problems.join('\n') : '계획 폴더 꼴 이상 없음'}\n`)
    return problems.length > 0 ? 1 : 0
  } catch (error) { writeStdout(`${failText(error, root)}\n`); return command === 'render' ? 0 : 1 }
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

function optionOf(argv, name) {
  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === `--${name}` && argv[i + 1]) return argv[i + 1]
    if (argv[i].startsWith(`--${name}=`)) return argv[i].slice(name.length + 3)
  }
  return null
}

const USAGE = 'usage: work-context <session-start|turn|post-edit> [--host claude|codex|muse] | <pre-edit|pre-dispatch> | <render|check-plan> [--cwd <dir>] | check-memory [--project <dir>]\n'
const HOOKS = Object.freeze({ 'session-start': ['SessionStart', runSessionStart], turn: ['UserPromptSubmit', runTurn], 'post-edit': ['PostToolUse', runPostEdit] })
const PRINTS = Object.freeze({ render: 'cwd', 'check-plan': 'cwd', 'check-memory': 'project' })
const GUARDS = Object.freeze({ 'pre-edit': runPreEdit, 'pre-dispatch': runPreDispatch })

function runCli({ argv = process.argv.slice(2), env = process.env, input, writeStdout, writeStderr, maxEnvelopeBytes = null } = {}) {
  const out = writeStdout || ((value) => process.stdout.write(value))
  const err = writeStderr || ((value) => process.stderr.write(value))
  const command = argv[0]
  if (PRINTS[command]) {
    const value = optionOf(argv, PRINTS[command])
    if (argv.length > 1 && value === null) { err(USAGE); return 2 }
    return command === 'check-memory' ? runCheckMemory({ project: value, env, writeStdout: out, writeStderr: err }) : runPrint({ command, cwd: value, env, writeStdout: out })
  }
  if (GUARDS[command]) {
    // a guard whose input cannot be read lets the call through
    try { return GUARDS[command]({ input: readHookInput(input), env, writeStdout: out }) } catch { return 0 }
  }
  if (HOOKS[command]) {
    const [eventName, run] = HOOKS[command]
    try {
      const payload = readHookInput(input)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('hook input must be an object')
      return run({ input: payload, env, writeStdout: out, maxEnvelopeBytes, host: optionOf(argv, 'host') })
    } catch (error) { out(hookJson(eventName, failText(error))); return 0 }
  }
  err(USAGE)
  return 0
}

module.exports = { HARD_FULL_CHARS, STATUS_FIELDS, NEW_STATUS_FIELDS, DEFAULT_DISPATCH_COMMANDS, loadWorkContextConfig, parseStatusHead, parsePlan, parseIntentFile, loadIntentLedger, inspectMemoryIndex, resolveActivePlan, loadContext, buildText, shapeWarnings, gitDirByWalk, recordPath, readRecord, directionItems, missingDirections, runCli }
if (require.main === module) process.exitCode = runCli()
