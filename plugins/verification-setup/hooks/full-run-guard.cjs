'use strict'
const { readInput, loadProject, stringList } = require('./project-config.cjs')

const FALLBACK_SELECT = '프로젝트의 고르기 명령'

function splitCommand(command) {
  const pieces = []
  let current = ''
  let quote = null
  const push = () => {
    pieces.push(current)
    current = ''
  }
  for (let i = 0; i < command.length; i += 1) {
    const ch = command[i]
    if (quote !== null) {
      current += ch
      if (ch === '\\' && quote === '"' && i + 1 < command.length) {
        current += command[i + 1]
        i += 1
      } else if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === '\\' && i + 1 < command.length) {
      current += ch + command[i + 1]
      i += 1
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      current += ch
      continue
    }
    if (ch === '\n' || ch === ';') {
      push()
      continue
    }
    if ((ch === '&' || ch === '|') && command[i + 1] === ch) {
      push()
      i += 1
      continue
    }
    if (ch === '|') {
      push()
      continue
    }
    current += ch
  }
  push()
  return pieces
}

function normalizePiece(piece) {
  let text = piece.trim()
  for (;;) {
    const next = text
      .replace(/^[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)\s*/, '')
      .replace(/^(?:env|command|exec|nohup|nice|time|sudo)(?:\s+|$)/, '')
      .replace(/^timeout\s+\S+(?:\s+|$)/, '')
    if (next === text) break
    text = next
  }
  text = text.replace(/(?:\s+\d*[<>]+&?\S*)+$/, '')
  return text.trim()
}

function isCd(text) {
  return /^cd(\s|$)/.test(text)
}

function compile(patterns) {
  const out = []
  for (const source of patterns) {
    try {
      out.push(new RegExp(source))
    } catch {
      process.stderr.write(`verification-setup: fullRun 정규식 ${source} 를 읽지 못해 건너뛴다\n`)
    }
  }
  return out
}

function firstFullRun(command, regexes) {
  for (const piece of splitCommand(command)) {
    const text = normalizePiece(piece)
    if (text === '' || isCd(text)) continue
    if (regexes.some((regex) => regex.test(text))) return text
  }
  return null
}

function main() {
  const input = readInput()
  if (!input || input.tool_name !== 'Bash') return 0
  const command = input.tool_input && input.tool_input.command
  if (typeof command !== 'string' || command === '') return 0
  const project = loadProject(input.cwd)
  if (project === null) return 0
  const patterns = stringList(project.config.fullRun)
  if (patterns.length === 0) return 0
  const hit = firstFullRun(command, compile(patterns))
  if (hit === null) return 0
  const select = typeof project.config.select === 'string' && project.config.select !== '' ? project.config.select : FALLBACK_SELECT
  const reason = `\`${hit}\` 은 이 프로젝트에서 전체 시험 실행이다. 바뀐 것과 이어진 시험만 돌린다: \`${select}\`. 전체가 꼭 필요하면 사용자에게 먼저 묻는다.`
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }) + '\n')
  return 0
}

process.exitCode = main()
