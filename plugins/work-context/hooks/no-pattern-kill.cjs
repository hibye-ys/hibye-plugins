'use strict'
const fs = require('node:fs')

const REASON = '이름·무늬로 프로세스를 끊지 않는다. 같은 머신의 다른 세션이 띄운 같은 이름 프로세스까지 끊긴다. 내가 띄운 프로세스는 그 pid($! 로 받은 값)나 TaskStop 으로만 정리한다.'

function commandName(piece) {
  let rest = piece.trim()
  while (rest !== '') {
    const word = rest.split(/\s+/, 1)[0]
    if (word === 'sudo' || word === 'command' || word === 'exec' || /^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) {
      rest = rest.slice(word.length).trim()
      continue
    }
    return word
  }
  return ''
}

function deny() {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: REASON } }) + '\n')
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
  const parts = command.split(/(&&|\|\||;|\||\n|\$\(|`)/)
  const names = []
  for (let i = 0; i < parts.length; i += 2) names.push(commandName(parts[i]))
  for (const name of names) {
    if (name === 'pkill' || name === 'killall') {
      deny()
      return 0
    }
  }
  for (let i = 0; i + 1 < names.length; i += 1) {
    if (names[i] === 'pgrep' && parts[i * 2 + 1] === '|' && names[i + 1] === 'xargs' && parts[i * 2 + 2].split(/\s+/).includes('kill')) {
      deny()
      return 0
    }
  }
  if (names.includes('kill') && (command.includes('$(pgrep') || command.includes('`pgrep'))) {
    deny()
    return 0
  }
  return 0
}

process.exitCode = main()
