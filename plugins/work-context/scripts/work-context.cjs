#!/usr/bin/env node
'use strict'
/*
 * work-context — inject the active plan folder (status/inject files) plus the
 * intent and memory indexes into Claude Code conversations.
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
const SHORT_GOAL_CHARS = 200
const RECORD_VERSION = 2
const MAX_BROKEN_PLANS = 8
const DIRECTIVE_LINE_LIMIT = 150
const DIRECTIVE_SECTION_LIMIT = 1500
const HEAD_FIELD_LIMIT = 150
const PLAN_ROW_LIMIT = 300
const WARN_NAME_COUNT = 3
const MAX_EVIDENCE_FILES = 3000
const MAX_PLAN_MD_FILES = 10000
const DESIGN_STATUS_LINE = /^상태:\s*(초안|확정|구현 끝)(\s|·|$)/
const DESIGN_HEAD_LINES = 6
const CHECKLIST_REL = 'skills/work-context/assets/checklist.md'
const CUT_NOTE_RESERVE = 100
const CHECKLIST_FILE = path.resolve(__dirname, '..', CHECKLIST_REL)

// The checklist is one file (assets/checklist.md), injected as written. A
// missing or empty file is reported in the injected text, never silently blank.
function checklistText() {
  try {
    const text = fs.readFileSync(CHECKLIST_FILE, 'utf8').trim()
    if (text) return text
    return `점검 질문 파일이 비어 있다: ${CHECKLIST_REL} — 점검 질문 없이 진행하지 말고 스킬 5절을 연다`
  } catch (error) {
    return `점검 질문 파일을 읽지 못했다: ${CHECKLIST_REL} (${error.code || error.message}) — 점검 질문 없이 진행하지 말고 스킬 5절을 연다`
  }
}

const STATUS_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '지금 단계', '다음 한 가지', '브랜치', '상태'])
const NOW_FIELDS = Object.freeze(['작업 id', '맡은 쪽', '지금 단계', '다음 한 가지'])
const CHECK_FIELD = '점검'
const PLAN_LINK_FIELD = '계획'
const DEFAULT_CHECKPOINT_COMMANDS = Object.freeze(['git push', 'gh pr create', 'gh pr merge', 'orca orchestration worker-start'])
const STATUS_VALUES = Object.freeze(['진행', '멈춤', '끝남'])
const STATUS_DONE = '끝남'
const INJECT_SECTIONS = Object.freeze(['목표', '지시', '읽을 곳'])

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
  keys(config, ['schema_version', 'plans', 'memory', 'intent', 'checkpoints'], 'config')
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
  return { enabled: true, repoRoot: root, configPath, plans: config.plans, memory: config.memory, intent: config.intent, checkpointCommands }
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
  STATUS_FIELDS.forEach((field, i) => {
    const line = lines[start + i]
    if (line === undefined) { errors.push(`${fileRel}: '${field}:' 줄이 없다`); return }
    if (!line.startsWith(`${field}:`)) { errors.push(`${fileRel}: ${start + i + 1}번째 줄이 '${field}:'로 시작하지 않는다`); return }
    headLines.push(line)
    const value = line.slice(field.length + 1).trim()
    if (!value) { errors.push(`${fileRel}: '${field}:' 값이 비었다`); return }
    head[field] = value
  })
  if (head['상태'] && !STATUS_VALUES.includes(head['상태'])) errors.push(`${fileRel}: '상태:' 값이 '진행|멈춤|끝남'이 아니다`)
  // Optional seventh line: the latest check answer, rewritten in place.
  const checkLine = lines[start + STATUS_FIELDS.length]
  if (checkLine !== undefined && checkLine.startsWith(`${CHECK_FIELD}:`)) {
    const value = checkLine.slice(CHECK_FIELD.length + 1).trim()
    // An optional line must never hide the plan folder: an empty one is only reported.
    if (!value) warnings.push(`${fileRel}: '${CHECK_FIELD}:' 줄이 비었다 — 줄을 지우거나 답 한 줄을 적는다`)
    else { headLines.push(checkLine); head[CHECK_FIELD] = value }
  }
  return { head, headLines, errors, warnings, body: statusBody(lines, start) }
}

// status.md is the head and nothing else. The head is the six fields, then at most the optional
// 점검 and 계획 lines in either order (an empty 점검 line is still a head line). Whatever
// non-blank text follows is body: counted here, reported by the full injection only.
function statusBody(lines, start = 2) {
  let at = start + STATUS_FIELDS.length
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
    for (const name of INJECT_SECTIONS) {
      if (trimmed === `## ${name}` && at[name] === undefined) at[name] = i
    }
  })
  for (const name of INJECT_SECTIONS) if (at[name] === undefined) missing.push(name)
  const ordered = INJECT_SECTIONS.filter((name) => at[name] !== undefined)
  for (let i = 1; i < ordered.length; i++) {
    if (at[ordered[i]] < at[ordered[i - 1]]) { problems.push(`${fileRel}: '## 목표/지시/읽을 곳' 순서가 바뀌었다`); break }
  }
  for (const name of INJECT_SECTIONS) {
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

function nowLines(ctx, { withCheck = true } = {}) {
  const fileRel = ctx.plan.statusRel
  if (ctx.statusText === null) return [`${fileRel} 없음${ctx.statusError ? ` (${ctx.statusError})` : ''}`]
  if (ctx.statusParsed.errors.length > 0) return [...ctx.statusParsed.errors]
  const shown = withCheck ? [...NOW_FIELDS, CHECK_FIELD] : NOW_FIELDS
  const verbatim = ctx.statusParsed.headLines.filter((line) => shown.some((field) => line.startsWith(`${field}:`)))
  return [...verbatim, `(source: ${fileRel})`]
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
const PLAN_COLUMNS = Object.freeze(['목표', '지금', '지시', '읽을 곳'])
function planColumnLines(ctx, key, { withCheck = true } = {}) {
  if (key === '지금') return nowLines(ctx, { withCheck })
  return injectSectionLines(ctx, key)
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
  if (ctx.statusParsed && ctx.statusParsed.errors.length === 0) {
    for (const message of ctx.statusParsed.warnings) out.push({ key: '지금', text: `WORK_CONTEXT_WARN: ${message}` })
    for (const field of ['지금 단계', '다음 한 가지']) {
      const n = ctx.statusParsed.head[field].length
      if (n > HEAD_FIELD_LIMIT) warn('지금', field, n, HEAD_FIELD_LIMIT)
    }
  }
  return out
}

// --- plan folder shape ---------------------------------------------------------------
// Five checks on how the folder is written. They read the plan folder's files (plan.md, tasks/,
// evidence/, design*.md), so only the full injection runs them: never a short turn, never a
// plan-file edit. Each kind is one WARN line with a count and the first few names. Nothing blocks.
function namesOf(items) {
  const shown = items.slice(0, WARN_NAME_COUNT).join(' · ')
  return items.length > WARN_NAME_COUNT ? `${shown} 외 ${items.length - WARN_NAME_COUNT}` : shown
}

const splitRow = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
const isSeparatorRow = (cells) => cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell))
const rowId = (cell) => cell.replace(/^\[([^\]]*)\]\([^)]*\)$/, '$1').replace(/[`*]/g, '').trim()

// Rows of the tables under `## 과업` in plan.md. A row is done when its 상태 column starts with
// 끝남. An older table without a 상태 header counts a cell from the third column on that starts with
// 끝남, so a result text that begins with 끝남 does not.
function planTaskRows(text) {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => /^##\s+과업/.test(line))
  if (start < 0) return []
  const rows = []
  let header = null
  let sawSeparator = false
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (/^##\s/.test(line)) break
    if (!line.trimStart().startsWith('|')) { header = null; sawSeparator = false; continue }
    const cells = splitRow(line)
    if (header === null) { header = cells; sawSeparator = false; continue }
    if (!sawSeparator) { sawSeparator = isSeparatorRow(cells); if (sawSeparator) continue }
    const statusColumn = header.indexOf('상태')
    const done = statusColumn >= 0 ? (cells[statusColumn] || '').startsWith('끝남') : cells.slice(2).some((cell) => cell.startsWith('끝남'))
    rows.push({ id: rowId(cells[0] || ''), length: line.length, done })
  }
  return rows
}

// Files below dir (posix paths relative to it) that pass `accept`; stops at `max` accepted files.
function listFilesBelow(dir, accept, max) {
  const out = []
  const walk = (abs, rel) => {
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      if (out.length >= max || entry.name.startsWith('.')) continue
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(path.join(abs, entry.name), childRel)
      else if (entry.isFile() && accept(childRel)) out.push(childRel)
    }
  }
  walk(dir, '')
  return out
}

// Where a markdown file points inside this plan folder: link targets (`](x)` and `](<x y>)`) are
// resolved from the file's own folder, so `../p2/evidence/x.md` is another folder's file and counts
// for nothing here. A bare `evidence/…` mention in prose is read from the plan folder root.
const MARKDOWN_TARGET = /\]\((?:<([^>]+)>|([^)\s]+))/g
const BARE_EVIDENCE = /(?<![\w./-])evidence\/[^\s)\]>"'`<|]+/g
function cleanRef(raw) {
  let ref = raw
  try { ref = decodeURIComponent(ref) } catch { /* keep as written */ }
  return ref.replace(/[#?].*$/, '').replace(/:\d+(-\d+)?$/, '').replace(/[.,;:]+$/, '')
}
function evidenceTargets(text, rel) {
  const found = []
  const add = (target) => {
    const resolved = path.posix.normalize(target).replace(/\/+$/, '')
    if (resolved.startsWith('evidence/')) found.push(resolved.slice('evidence/'.length))
  }
  for (const match of text.matchAll(MARKDOWN_TARGET)) {
    const raw = match[1] ?? match[2]
    if (/^([a-z][a-z0-9+.-]*:|#)/i.test(raw)) continue
    add(path.posix.join(path.posix.dirname(rel), cleanRef(raw)))
  }
  for (const match of text.replace(MARKDOWN_TARGET, '').matchAll(BARE_EVIDENCE)) add(cleanRef(match[0]))
  return found
}

// Evidence files that no .md of the plan folder links to. A link to a folder covers what is inside.
// What an evidence .md links to counts only once that .md is itself linked.
function unlinkedEvidence(dir) {
  const evidenceDir = path.join(dir, 'evidence')
  let files
  try { files = listFilesBelow(evidenceDir, () => true, MAX_EVIDENCE_FILES).sort() } catch { return [] }
  if (files.length === 0) return []
  const targetsOf = (rel) => {
    try {
      const abs = path.join(dir, rel)
      if (fs.statSync(abs).size > 2_000_000) return []
      return evidenceTargets(fs.readFileSync(abs, 'utf8'), rel)
    } catch { return [] }
  }
  const referenced = new Set()
  const covered = (file) => { const parts = file.split('/'); return parts.some((_, i) => referenced.has(parts.slice(0, i + 1).join('/'))) }
  const mdOutside = listFilesBelow(dir, (file) => file.endsWith('.md') && !file.startsWith('evidence/'), MAX_PLAN_MD_FILES)
  for (const rel of mdOutside) for (const target of targetsOf(rel)) referenced.add(target)
  const evidenceMd = files.filter((file) => file.endsWith('.md'))
  const read = new Set()
  for (let grew = true; grew;) {
    grew = false
    for (const file of evidenceMd) {
      if (read.has(file) || !covered(file)) continue
      read.add(file)
      for (const target of targetsOf(`evidence/${file}`)) if (!referenced.has(target)) { referenced.add(target); grew = true }
    }
  }
  return files.filter((file) => !covered(file))
}

function designWithoutState(dir) {
  let names
  try { names = fs.readdirSync(dir).filter((name) => /^design(-[^/]+)?\.md$/.test(name)).sort() } catch { return [] }
  return names.filter((name) => {
    try { return !fs.readFileSync(path.join(dir, name), 'utf8').split('\n').slice(0, DESIGN_HEAD_LINES).some((line) => DESIGN_STATUS_LINE.test(line)) } catch { return false }
  })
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
  let rows = []
  try { rows = planTaskRows(fs.readFileSync(path.join(dir, 'plan.md'), 'utf8')) } catch { /* no plan.md */ }
  const long = rows.filter((row) => row.length > PLAN_ROW_LIMIT)
  if (long.length > 0) warn('긴 plan 줄', long.length, `plan.md 과업 표 ${long.length}줄이 ${PLAN_ROW_LIMIT}자를 넘는다 — ${namesOf(long.map((row) => `${row.id} ${row.length}자`))}`)
  const leftover = rows.filter((row) => row.done && /^[\w.가-힣-]+$/.test(row.id) && fs.existsSync(path.join(dir, 'tasks', `${row.id}.md`)))
  if (leftover.length > 0) warn('남은 카드', leftover.length, `plan.md 에서 끝남인 과업의 카드가 남아 있다 ${leftover.length}개 — ${namesOf(leftover.map((row) => `${row.id}.md`))}`)
  const unlinked = unlinkedEvidence(dir)
  if (unlinked.length > 0) warn('링크 없는 evidence', unlinked.length, `evidence/ 에 어디서도 링크되지 않은 파일 ${unlinked.length}개 — ${namesOf(unlinked)}`)
  const bare = designWithoutState(dir)
  if (bare.length > 0) warn('상태 없는 design', bare.length, `design 파일 머리에 상태 줄(상태: 초안 | 확정 | 구현 끝)이 없다 ${bare.length}개 — ${namesOf(bare)}`)
  return out
}

// The five shape warnings as one line, used only when the full text would not fit the host ceiling.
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

function assembleFull(ctx, memoryTier, groupShape = false, splitMemory = false) {
  const columns = []
  const head = []
  const warns = []
  if (ctx.plan.planRel) {
    head.push(`WORK_CONTEXT full · 계획 폴더: ${ctx.plan.planRel} · checkout: ${ctx.root}`)
    if (ctx.plan.others.length > 0) head.push(`같은 브랜치의 다른 계획 폴더: ${ctx.plan.others.join(', ')}`)
    columns.push({ label: '목표', text: columnText('목표', planColumnLines(ctx, '목표')) })
    columns.push({ label: '지금', text: columnText('지금', planColumnLines(ctx, '지금')) })
    columns.push({ label: '지시', text: columnText('지시', planColumnLines(ctx, '지시')) })
    columns.push({ label: '체크리스트', text: columnText('체크리스트', [checklistText()]) })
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
    columns.push({ label: '체크리스트', text: columnText('체크리스트', [checklistText()]) })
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
// notices, not what the work reads), then the memory index is narrowed (first section, then a pointer)
// and only then is the text cut, with a note naming what was lost.
// With splitMemory the memory index is left out: the host runs a second hook that carries it as its own
// string (buildMemoryText), so nothing here has to shrink to make room for it.
function buildFullText(ctx, { maxChars = HARD_FULL_CHARS, maxEnvelopeBytes = null, splitMemory = false } = {}) {
  const fits = (text) => text.length <= maxChars && (maxEnvelopeBytes === null || Buffer.byteLength(hookJson('UserPromptSubmit', text), 'utf8') <= maxEnvelopeBytes)
  const foldable = ctx.plan.planRel && structureWarnings(ctx).length > 1
  const attempts = [[0, false], ...(foldable ? [[0, true]] : []), [1, foldable], [2, foldable], [3, foldable]]
  ctx.shapeGrouped = false
  let last = null
  let lastGrouped = false
  for (const [tier, grouped] of attempts) {
    if (tier > 0 && (!ctx.settings.memory || splitMemory)) break
    const built = assembleFull(ctx, tier, grouped, splitMemory)
    if (built === null) continue
    if (fits(built.text)) { ctx.shapeGrouped = grouped; return built.text }
    last = built
    lastGrouped = grouped
  }
  ctx.shapeGrouped = lastGrouped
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

function renderShortText(ctx, extra = []) {
  if (!ctx.plan.planRel) return checklistText()
  let goal = ''
  let changed = []
  if (ctx.injectText !== null && !ctx.injectParsed.missing.includes('목표')) {
    const stripped = (ctx.injectParsed.sections['목표'] || '').split('\n').map((line) => line.trim().replace(/^>\s*/, '').trim()).filter((line) => line !== '')
    goal = stripped[0] || ''
    changed = stripped.slice(1).filter((line) => line.startsWith('바뀜:'))
  }
  if (!goal) goal = `(${ctx.plan.injectRel}의 '## 목표' 없음)`
  const cut = (line) => Array.from(line).slice(0, SHORT_GOAL_CHARS).join('')
  // Directive and head warnings repeat every turn until the files are fixed.
  const warns = lengthWarnings(ctx).map((w) => w.text)
  return [`WORK_CONTEXT short · 목표: ${cut(goal)}`, ...changed.map(cut), ...warns, ...extra, checklistText()].join('\n')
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

function headState(ctx) {
  const head = ctx.statusParsed && ctx.statusParsed.errors.length === 0 ? ctx.statusParsed.head : {}
  return { stage: head['지금 단계'] ?? null, check: head[CHECK_FIELD] ?? null }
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

function runSessionStart({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const sessionId = sessionIdOf(input)
    if (sessionId) writeFullRecord(recordPath(sessionId, ctx.root, env), input, ctx)
    writeStdout(hookJson('SessionStart', buildFullText(ctx, { maxEnvelopeBytes, splitMemory })))
  } catch (error) { writeStdout(hookJson('SessionStart', failText(error, root))) }
  return 0
}

// The memory index as its own hook output. Session start (compact included) always carries it; a turn
// carries it only for a session that has no record of being shown it, or that has no session id at all,
// which is when the full text is sent on a turn. Its record is a file of its own: this hook and the
// full-text hook run side by side.
function runMemory({ input, event, env = process.env, writeStdout = (value) => process.stdout.write(value) } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled || !ctx.settings.memory) return 0
    root = ctx.root
    const sessionId = sessionIdOf(input)
    const file = sessionId ? recordPath(`${sessionId}:memory`, ctx.root, env) : null
    if (event === 'UserPromptSubmit' && file && fs.existsSync(file)) return 0
    if (file) writeRecord(file, { version: RECORD_VERSION, session_id: sessionId, root: ctx.root, shown: 'memory', updated_at: new Date().toISOString() })
    writeStdout(hookJson(event, buildMemoryText(ctx)))
  } catch (error) { writeStdout(hookJson(event, failText(error, root))) }
  return 0
}

function runTurn({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false } = {}) {
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const sessionId = sessionIdOf(input)
    const record = sessionId ? readRecord(recordPath(sessionId, ctx.root, env)) : null
    const prints = ctx.plan.planRel ? columnPrints(ctx) : {}
    const pending = record && record.pendingCleanup && prints['지시'] === record.pendingCleanup.directives ? record.pendingCleanup : null
    if (!record || record.fingerprint !== fingerprintOf(ctx)) {
      if (sessionId) writeFullRecord(recordPath(sessionId, ctx.root, env), input, ctx, { pendingCleanup: pending })
      const full = buildFullText(ctx, { maxEnvelopeBytes, splitMemory })
      writeStdout(hookJson('UserPromptSubmit', pending ? `${full}\n\n${STAGE_PENDING_WARN}` : full))
    } else {
      writeStdout(hookJson('UserPromptSubmit', renderShortText(ctx, pending ? [STAGE_PENDING_WARN] : [])))
    }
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
function configuredCheckpoints(startDir) {
  let dir = path.resolve(startDir)
  for (;;) {
    const file = path.join(dir, CONFIG_FILE)
    if (fs.existsSync(file)) {
      try {
        const list = JSON.parse(fs.readFileSync(file, 'utf8'))?.checkpoints?.commands
        return Array.isArray(list) && list.every((x) => typeof x === 'string' && x.trim()) ? list.map((x) => x.trim()) : null
      } catch { return null }
    }
    const up = path.dirname(dir)
    if (up === dir) return null
    dir = up
  }
}

function runCheckpoint({ input, env, commands, writeStdout }) {
  // Config trouble is already reported by session-start and turn; a shell call must stay silent.
  try {
    const cwd = startDirFromInput(input)
    if (matchCommands(commands, DEFAULT_CHECKPOINT_COMMANDS) === null) {
      const custom = configuredCheckpoints(cwd)
      if (custom === null || matchCommands(commands, custom) === null) return
    }
    // a possible checkpoint: only now ask git
    const settings = loadWorkContextConfig({ repoRoot: cwd, env })
    if (!settings.enabled || !settings.plans) return
    const hit = matchCommands(commands, settings.checkpointCommands)
    if (!hit) return
    if (!resolveActivePlan({ config: settings, env }).planRel) return
    writeStdout(hookJson('PostToolUse', [`WORK_CONTEXT checkpoint · ${hit} 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문). status.md 머리의 지금 단계·다음 한 가지가 지금과 맞는가`, checklistText()].join('\n')))
  } catch { /* never block a shell call */ }
}

const STAGE_CHANGED_LINE = '단계가 바뀌었다 — 지시 칸에서 끝난 지시를 걷어 내고, 점검 질문에 답해 status.md 머리 점검 줄을 고쳐 쓴다.'
const STAGE_PENDING_WARN = 'WORK_CONTEXT_WARN: 단계가 바뀐 뒤 지시 칸을 아직 고치지 않았다 — 이번 턴에 끝난 지시를 걷어 낸다'

function runPostEdit({ input, env = process.env, writeStdout = (value) => process.stdout.write(value), maxEnvelopeBytes = null, splitMemory = false } = {}) {
  // A call that edits files (apply_patch text in any shape) is an edit, whatever else it looks like.
  const candidates = collectEditCandidates(input?.tool_input)
  if (candidates.length === 0) {
    const commands = shellCommandsOf(input?.tool_input)
    if (commands) runCheckpoint({ input, env, commands, writeStdout })
    return 0
  }
  let root = null
  try {
    const ctx = loadContext({ startDir: startDirFromInput(input), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    if (!ctx.plan.planRel) return 0
    const touches = candidates.some((filePath) => [ctx.injectAbs, ctx.statusAbs].some((target) => target && sameFile(ctx.root, filePath, target)))
    if (!touches) return 0
    const sessionId = sessionIdOf(input)
    const file = sessionId ? recordPath(sessionId, ctx.root, env) : null
    const record = file ? readRecord(file) : null
    if (!record || !record.fields || typeof record.fields !== 'object' || record.plan_folder !== ctx.plan.planRel) {
      // Nothing known about what this session was shown for this plan folder: send everything.
      if (file) writeFullRecord(file, input, ctx)
      writeStdout(hookJson('PostToolUse', buildFullText(ctx, { maxEnvelopeBytes, splitMemory })))
      return 0
    }
    const prints = columnPrints(ctx)
    const changed = PLAN_COLUMNS.filter((key) => record.fields[key] !== prints[key])
    const now = headState(ctx)
    const before = record.head || null
    const stageChanged = before !== null && before.stage !== null && now.stage !== null && before.stage !== now.stage
    const remind = stageChanged && before.check === now.check
    const pending = remind ? { stage: now.stage, directives: prints['지시'] } : (record.pendingCleanup && prints['지시'] === record.pendingCleanup.directives ? record.pendingCleanup : null)
    writeFullRecord(file, input, ctx, { pendingCleanup: pending })
    if (changed.length === 0) return 0
    const warns = lengthWarnings(ctx).filter((w) => changed.includes(w.key)).map((w) => w.text)
    const blocks = [[`WORK_CONTEXT update · 바뀐 칸: ${changed.join(', ')}`, ...warns].join('\n'), ...changed.map((key) => columnText(key, planColumnLines(ctx, key)))]
    if (remind) blocks.push([STAGE_CHANGED_LINE, checklistText()].join('\n'))
    writeStdout(hookJson('PostToolUse', blocks.join('\n\n')))
  } catch (error) { writeStdout(hookJson('PostToolUse', failText(error, root))) }
  return 0
}

function runRender({ mode = 'full', cwd = null, env = process.env, writeStdout = (value) => process.stdout.write(value), writeStderr = (value) => process.stderr.write(value) } = {}) {
  if (mode !== 'full' && mode !== 'short') { writeStderr('usage: work-context render --mode full|short --cwd <dir>\n'); return 0 }
  let root = null
  try {
    const ctx = loadContext({ startDir: cwd || process.cwd(), env })
    if (!ctx.enabled) return 0
    root = ctx.root
    const text = mode === 'full' ? buildFullText(ctx) : renderShortText(ctx)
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
  const usage = 'usage: work-context <session-start|turn|post-edit|session-start-memory|turn-memory|render|check-memory> [--split-memory] [--mode full|short] [--cwd <dir>] [--project <dir>]\n'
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
    if (command === 'session-start' || command === 'turn' || command === 'post-edit' || MEMORY_EVENTS[command]) {
      const payload = readHookInput(input)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('hook input must be an object')
      if (MEMORY_EVENTS[command]) return runMemory({ input: payload, event: MEMORY_EVENTS[command], env, writeStdout: out })
      const splitMemory = argv.slice(1).includes('--split-memory')
      if (command === 'session-start') return runSessionStart({ input: payload, env, writeStdout: out, maxEnvelopeBytes, splitMemory })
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

module.exports = { MAX_FULL_CHARS, HARD_FULL_CHARS, DEFAULT_CHECKPOINT_COMMANDS, checklistText, STATUS_FIELDS, INJECT_SECTIONS, loadWorkContextConfig, parseStatusHead, parseInject, parseIntentFile, idLabel, loadIntentLedger, loadMemoryIndex, inspectMemoryIndex, resolveActivePlan, loadContext, buildFullText, buildMemoryText, renderShortText, fingerprintOf, recordDirectory, recordPath, readRecord, runSessionStart, runMemory, runTurn, runPostEdit, runRender, runCheckMemory, runCli }
if (require.main === module) process.exitCode = runCli()
