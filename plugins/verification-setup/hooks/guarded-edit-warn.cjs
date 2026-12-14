'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { readInput, loadProject, stringList } = require('./project-config.cjs')

const PATCH_LINE = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/
const MOVE_LINE = /^\*\*\* Move to: (.+)$/

function editCandidates(toolInput) {
  const candidates = []
  if (!toolInput || typeof toolInput !== 'object') return candidates
  for (const key of ['file_path', 'notebook_path']) {
    if (typeof toolInput[key] === 'string' && toolInput[key] !== '') candidates.push(toolInput[key])
  }
  const scan = (value, depth) => {
    if (typeof value === 'string') {
      for (const raw of value.split('\n')) {
        const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
        const found = PATCH_LINE.exec(line) || MOVE_LINE.exec(line)
        if (found && found[1].trim() !== '') candidates.push(found[1].trim())
      }
      return
    }
    if (value === null || typeof value !== 'object' || depth >= 4) return
    for (const child of Array.isArray(value) ? value : Object.values(value)) scan(child, depth + 1)
  }
  scan(toolInput, 0)
  return candidates
}

function realish(abs) {
  const tail = []
  let current = abs
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...tail)
    } catch {
      const parent = path.dirname(current)
      if (parent === current) return abs
      tail.unshift(path.basename(current))
      current = parent
    }
  }
}

function relativeTo(root, cwd, candidate) {
  const abs = realish(path.resolve(cwd, candidate))
  const rel = path.relative(realish(root), abs)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return rel.split(path.sep).join('/')
}

function isGuarded(rel, guarded) {
  return guarded.some((entry) => {
    const clean = entry.replace(/^\.\//, '')
    return clean.endsWith('/') ? rel.startsWith(clean) : rel === clean
  })
}

function main() {
  const input = readInput()
  if (!input) return 0
  const candidates = editCandidates(input.tool_input)
  if (candidates.length === 0) return 0
  const project = loadProject(input.cwd)
  if (project === null) return 0
  const guarded = stringList(project.config.guarded)
  if (guarded.length === 0) return 0
  const cwd = typeof input.cwd === 'string' && input.cwd !== '' ? input.cwd : process.cwd()
  const hits = []
  for (const candidate of candidates) {
    const rel = relativeTo(project.root, cwd, candidate)
    if (rel !== null && isGuarded(rel, guarded) && !hits.includes(rel)) hits.push(rel)
  }
  if (hits.length === 0) return 0
  const text = hits
    .map((rel) => `\`${rel}\` 는 검사 장치다. 시험 수·예산·합격선을 맞추려고 고친 것이면 되돌리고 지도 줄에 까닭을 적는다. 이 일이 검사 장치 자체를 고치는 일이면 그대로 간다.`)
    .join('\n')
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: text } }) + '\n')
  return 0
}

process.exitCode = main()
