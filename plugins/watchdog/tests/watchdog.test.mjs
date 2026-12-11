import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../skills/watchdog/scripts')
const dir = mkdtempSync(path.join(tmpdir(), 'watchdog-'))
const put = (name, text) => {
  const file = path.join(dir, name)
  writeFileSync(file, text)
  return file
}
const run = (script, args, input = '') => spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { input, encoding: 'utf8' })

const plan = put('plan.md', [
  '| id | 무엇 | 맡는 쪽 | 선행 | 상태 |',
  '| --- | --- | --- | --- | --- |',
  '| A | 앞 일 | 일꾼 | — | 끝남 — 병합 |',
  '| B | A 뒤 일 | 일꾼 | A | 대기 |',
  '| C | B 뒤 일 | 일꾼 | B | 대기 |',
].join('\n'))

test('ready-rows: 선행이 모두 끝난 줄만 띄울 수 있다고 낸다', () => {
  const rows = JSON.parse(run('ready-rows.mjs', [plan]).stdout)
  assert.deepEqual(rows.map((row) => [row.id, row.ready]), [['B', true], ['C', false]])
})

test('deferred-rows: 줄 표시 없는 미룬 글만 뽑는다', () => {
  const note = put('note.md', ['- 이건 나중에 한다', '- 이것도 나중에 한다 → B', '- 이건 지금 끝냈다'].join('\n'))
  const result = run('deferred-rows.mjs', ['text', '--plan', plan, '--file', note])
  assert.deepEqual(JSON.parse(result.stdout), ['- 이건 나중에 한다'])
  assert.equal(result.status, 1)
})

test('verify-cost: 재사용 0 관문·넓은 검증 지시서·손 검사를 잡고 고친 지시서는 넘긴다', () => {
  const runs = put('runs.json', JSON.stringify([{ sha: 'aaaaaaaaaaaa', picked: 12, reused: 0 }, { sha: 'bbbbbbbbbbbb', picked: 12, reused: 9 }]))
  const wide = put('wide.md', '돌릴 것: pnpm -F web test:unit\n')
  const narrow = put('narrow.md', '검증 범위: 바뀐 시험만\n돌릴 것: pnpm -F web test:unit\n')
  const now = new Date().toISOString()
  const transcript = [
    JSON.stringify({ timestamp: now, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'pnpm -F web run lint' } }] } }),
    JSON.stringify({ timestamp: now, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'git status' } }] } }),
    JSON.stringify({ timestamp: now, message: { content: [{ type: 'tool_use', name: 'Write', input: { content: '지시서: pnpm -F web run lint' } }] } }),
  ].join('\n')
  const result = run('verify-cost.mjs', ['--runs', runs, '--spec', wide, '--spec', narrow, '--broad', 'pnpm -F \\S+ test:unit', '--override', '검증 범위:', '--hand', 'pnpm -F \\S+ run lint', '--transcript-stdin', '--minutes', '10'], transcript)
  assert.equal(result.status, 1)
  const lines = result.stdout.trim().split('\n')
  assert.equal(lines.length, 3)
  assert.match(lines[0], /재사용 0\/12: aaaaaaaaa/)
  assert.match(lines[1], /wide\.md:1/)
  assert.match(lines[2], /손으로 돌린 넓은 검사 호출 1개/)
})

test('verify-cost: 아무것도 걸리지 않으면 없음', () => {
  const result = run('verify-cost.mjs', ['--runs', put('ok.json', JSON.stringify([{ picked: 3, reused: 3 }]))])
  assert.equal(result.stdout.trim(), '없음')
  assert.equal(result.status, 0)
})
