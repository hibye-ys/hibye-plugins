'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const HOOK = path.resolve(__dirname, '../hooks/no-pattern-kill.cjs')

function run(payload) {
  return spawnSync(process.execPath, [HOOK], { input: JSON.stringify(payload), encoding: 'utf8' })
}

test('이름·무늬로 끊는 명령은 막는다', () => {
  const commands = [
    'pkill -f "node --test" || true',
    'cd /tmp/x && pkill -f vitest',
    'killall node',
    'kill $(pgrep -f vitest)',
    'pgrep -f vitest | xargs kill -9',
    '/usr/bin/pkill -f x',
    "bash -c 'pkill -f x'",
    "sh -c 'pkill -f x'",
    "zsh -c 'pkill -f x'",
    '(pkill -f x)',
    'timeout 5 pkill -f x',
    "ps aux | grep x | awk '{print $2}' | xargs kill",
  ]
  for (const command of commands) {
    const result = run({ tool_name: 'Bash', tool_input: { command } })
    assert.equal(result.status, 0, command)
    assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny', command)
  }
})

test('pid 로 끊는 명령과 다른 명령은 지난다', () => {
  const commands = [
    'kill 12345',
    'node --test a.test.mjs & p=$!; sleep 3; kill -TERM $p; wait $p',
    'kill -0 63978 2>/dev/null && echo alive',
    'rg -n pkill docs',
    'pgrep -fl "node --test"',
    'kill $!',
    'git commit -m "no pkill here"',
    'lsof -ti:3000 | xargs kill',
  ]
  for (const command of commands) {
    const result = run({ tool_name: 'Bash', tool_input: { command } })
    assert.equal(result.status, 0, command)
    assert.equal(result.stdout, '', command)
  }
})

test('Bash 가 아니면 보지 않는다', () => {
  const result = run({ tool_name: 'Write', tool_input: { command: 'pkill node' } })
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})
