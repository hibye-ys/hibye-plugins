'use strict'
const fs = require('node:fs')

const REASON = '이름·무늬로 프로세스를 끊지 않는다. 같은 머신의 다른 세션이 띄운 같은 이름 프로세스까지 끊긴다. 내가 띄운 프로세스는 그 pid($! 로 받은 값)나 TaskStop 으로만 정리한다.'

const SKIP = new Set(['sudo', 'command', 'exec', 'env', 'nohup', 'nice', 'time', 'xargs'])

function basename(word) {
  const index = word.lastIndexOf('/')
  return index < 0 ? word : word.slice(index + 1)
}

function isAssign(word) {
  return /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)
}

function pieceWords(piece) {
  const cleaned = piece.trim().replace(/^[({!]+/, '').trim()
  if (cleaned === '') return []
  return cleaned.split(/\s+/)
}

function commandName(piece) {
  const words = pieceWords(piece)
  let i = 0
  while (i < words.length) {
    const name = basename(words[i])
    if (name === 'timeout') {
      i += 2
      continue
    }
    if (SKIP.has(name) || isAssign(words[i])) {
      i += 1
      continue
    }
    return name
  }
  return ''
}

function isXargsKill(piece) {
  const words = pieceWords(piece)
  let i = 0
  while (i < words.length && (words[i] === 'sudo' || words[i] === 'command' || words[i] === 'exec' || isAssign(words[i]))) {
    i += 1
  }
  if (i >= words.length || basename(words[i]) !== 'xargs') return false
  return words.slice(i + 1).includes('kill')
}

function shellWords(text) {
  const words = []
  let current = ''
  let quote = null
  let started = false
  for (const ch of text) {
    if (quote !== null) {
      if (ch === quote) quote = null
      else current += ch
      started = true
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      started = true
      continue
    }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      if (started) {
        words.push(current)
        current = ''
        started = false
      }
      continue
    }
    current += ch
    started = true
  }
  if (started) words.push(current)
  return words
}

function dashCArg(piece) {
  const words = shellWords(piece)
  const at = words.indexOf('-c')
  if (at < 0 || at + 1 >= words.length) return null
  return words[at + 1]
}

function isPidSource(name) {
  return name === 'pgrep' || name === 'ps' || name === 'pidof'
}

function denied(command, depth) {
  const parts = command.split(/(&&|\|\||;|\||\n|\$\(|`)/)
  const pieces = []
  for (let i = 0; i < parts.length; i += 2) pieces.push(parts[i])
  const names = pieces.map(commandName)
  for (const name of names) {
    if (name === 'pkill' || name === 'killall') return true
  }
  let start = 0
  for (let end = 0; end < pieces.length; end += 1) {
    if (parts[end * 2 + 1] === '|' && end + 1 < pieces.length) continue
    for (let i = start; i <= end; i += 1) {
      if (!isPidSource(names[i])) continue
      for (let j = i + 1; j <= end; j += 1) {
        if (isXargsKill(pieces[j])) return true
      }
    }
    start = end + 1
  }
  if (names.includes('kill') && (command.includes('$(pgrep') || command.includes('$(pidof') || command.includes('`pgrep'))) return true
  if (depth < 1) {
    for (const piece of pieces) {
      const name = commandName(piece)
      if (name !== 'bash' && name !== 'sh' && name !== 'zsh') continue
      const inner = dashCArg(piece)
      if (inner !== null && inner !== '' && denied(inner, depth + 1)) return true
    }
  }
  return false
}

function main() {
  let input
  try {
    const raw = process.stdin.isTTY ? '' : fs.readFileSync(0, 'utf8')
    input = JSON.parse(raw)
  } catch {
    return 0
  }
  if (!input || typeof input !== 'object' || input.tool_name !== 'Bash') return 0
  const command = input.tool_input && input.tool_input.command
  if (typeof command !== 'string' || command === '') return 0
  if (denied(command, 0)) {
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: REASON } }) + '\n')
  }
  return 0
}

process.exitCode = main()
