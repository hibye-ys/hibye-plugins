import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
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
  const runs = put('runs.json', JSON.stringify([{ sha: 'cccccccccccc', tree: 't1', outcome: 'passed', picked: 12, reused: 12 }, { sha: 'aaaaaaaaaaaa', tree: 't1', outcome: 'passed', picked: 12, reused: 0 }]))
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

const planOf = (name, rows, extra = '') => put(name, ['| id | 무엇 | 맡는 쪽 | 선행 | 상태 |', '| --- | --- | --- | --- | --- |', ...rows].join('\n') + '\n' + extra)
const json = (name, value) => put(name, JSON.stringify(value))

test('resources: 기준 이상이면 0, 미달이면 1 로 끝난다', () => {
  const ok = run('resources.mjs', ['--cpu-idle', '67', '--mem-free', '47'])
  assert.equal(ok.stdout.trim(), 'CPU 유휴 67% · 메모리 여유 47%')
  assert.equal(ok.status, 0)
  const low = run('resources.mjs', ['--cpu-idle', '67', '--mem-free', '47', '--min-free', '60'])
  assert.equal(low.stdout.trim(), 'CPU 유휴 67% · 메모리 여유 47% · 기준 미달')
  assert.equal(low.status, 1)
})

test('resources: 재면 0~100 사이 두 값을 낸다', () => {
  const m = run('resources.mjs', ['--min-idle', '0', '--min-free', '0']).stdout.match(/^CPU 유휴 (\d+)% · 메모리 여유 (\d+)%/)
  assert.ok(m)
  for (const v of [m[1], m[2]]) assert.ok(Number(v) >= 0 && Number(v) <= 100)
})

test('wait-rows: 확인 명령이 0 으로 끝나면 풀림을 낸다', () => {
  const p = planOf('w1.md', ['| W1 | 외부 | 일꾼 | — | 대기 — 외부 |'], '\n## 대기 확인\n- W1: `echo 배포 끝났다`\n')
  const result = run('wait-rows.mjs', [p])
  assert.equal(result.stdout.trim(), 'W1: 대기 조건 풀림 — 배포 끝났다')
  assert.equal(result.status, 1)
})

test('wait-rows: 표 밖을 기다리는데 확인 줄이 없으면 낸다', () => {
  const p = planOf('w2.md', ['| W1 | 외부 | 일꾼 | — | 대기 — 외부 |', '| W2 | 뒤 | 일꾼 | W1 | 대기 |'])
  const result = run('wait-rows.mjs', [p])
  assert.equal(result.stdout.trim(), 'W1: 표 밖을 기다리는데 대기 확인 줄이 없음')
  assert.equal(result.status, 1)
})

test('wait-rows: 사람 줄과 실패한 확인은 내지 않는다', () => {
  const p = planOf('w3.md', ['| W1 | 외부 | 일꾼 | — | 대기 |', '| W2 | 외부 | 일꾼 | — | 대기 |'], '\n## 대기 확인\n- W1: 사람\n- W2: `exit 3`\n')
  const result = run('wait-rows.mjs', [p])
  assert.equal(result.stdout.trim(), '없음')
  assert.equal(result.status, 0)
})

const workerPlan = () => planOf('wk.md', [
  '| JDG-E | 판정 | 일꾼 | — | 대기 — 외부 |',
  '| JDG-E-9 | 판정 9 | 일꾼 | — | 끝남 — 병합 |',
  '| RUN | 실행 | 일꾼 | — | 진행 — 일꾼 |',
])

test('worker-rows: 진행 줄과 이어지지 않는 일꾼을 낸다', () => {
  const workers = json('wk1.json', [{ name: 'other-task', state: 'running' }, { name: 'run', state: 'running' }, { name: 'gone', state: 'done' }])
  const result = run('worker-rows.mjs', [workerPlan(), '--workers', workers])
  assert.equal(result.stdout.trim(), 'other-task: 진행 줄 없음')
  assert.equal(result.status, 1)
})

test('worker-rows: 일꾼이 도는데 상태칸이 대기인 줄을 낸다', () => {
  const workers = json('wk2.json', [{ name: 'jdg-e-ctx', state: 'running' }])
  const result = run('worker-rows.mjs', [workerPlan(), '--workers', workers])
  assert.equal(result.stdout.trim(), 'JDG-E: 일꾼 jdg-e-ctx 이 도는데 상태칸이 "대기 — 외부"')
})

test('worker-rows: 마지막 활동이 기준보다 오래된 일꾼을 낸다', () => {
  const workers = json('wk3.json', [{ name: 'run-a', state: 'running', lastActivityAt: '2026-01-01T00:00:00Z' }, { name: 'run-b', state: 'running', lastActivityAt: '2026-01-01T02:30:00Z' }])
  const result = run('worker-rows.mjs', [workerPlan(), '--workers', workers, '--now', '2026-01-01T03:00:00Z', '--idle-minutes', '120'])
  const lines = result.stdout.trim().split('\n')
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^run-a: .* · 마지막 활동 180분 전$/)
  assert.equal(result.status, 1)
})

test('worker-rows: 가장 긴 줄 id 로 잇는다', () => {
  const workers = json('wk4.json', [{ name: 'jdg-e-9-judge2', state: 'running' }])
  const result = run('worker-rows.mjs', [workerPlan(), '--workers', workers])
  assert.equal(result.stdout.trim(), 'jdg-e-9-judge2: 줄 JDG-E-9 는 끝남인데 일꾼이 남음')
})

const orderPlan = (name) => planOf(name, [
  '| A | 앞 | 일꾼 | — | 끝남 — 병합 |',
  '| B | 가운데 | 일꾼 | A | 진행 — #101 CI 대기 |',
  '| C | 뒤 | 일꾼 | B | 대기 |',
  '| D | 더 뒤 | 일꾼 | C | 대기 |',
  '| E | 더더 뒤 | 일꾼 | D | 대기 |',
], '\n순서: A → B → C → D → E\n')

test('order-rows: 순서 줄에서 핵심 경로를 읽는다', () => {
  const result = run('order-rows.mjs', [orderPlan('o1.md'), '--cpu-idle', '10', '--mem-free', '10'])
  const lines = result.stdout.trim().split('\n')
  assert.equal(lines[0], 'CPU 유휴 10% · 메모리 여유 10% · 핵심 경로 일꾼 없음 · 곁가지 일꾼 없음')
  assert.deepEqual(lines.slice(1).map((l) => l.split(':')[0]), ['B', 'C', 'D'])
  assert.equal(lines[1], 'B: 진행 — #101 CI 대기 | 기다림 없음 | 일꾼 없음')
  assert.equal(lines[2], 'C: 대기 | 기다림 B | 일꾼 없음')
  assert.equal(result.status, 0)
})

test('order-rows: 앞 줄 PR 이 열려 있고 일꾼이 없으면 쌓아 시작 가능을 낸다', () => {
  const workers = json('o2w.json', [{ name: 'b-impl', state: 'running' }])
  const prs = json('o2p.json', [{ number: 101, state: 'OPEN' }])
  const result = run('order-rows.mjs', [orderPlan('o2.md'), '--workers', workers, '--prs', prs, '--cpu-idle', '10', '--mem-free', '10'])
  const lines = result.stdout.trim().split('\n')
  assert.equal(lines[1], 'B: 진행 — #101 CI 대기 | 기다림 없음 | 일꾼 b-impl | 열린 PR #101')
  assert.equal(lines[2], 'C: 대기 | 기다림 B | 일꾼 없음 | ★ 앞 PR 열림 — 쌓아 시작 가능')
  assert.equal(result.status, 1)
})

const fakeGh = (name, body) => {
  const bin = path.join(dir, name)
  mkdirSync(bin, { recursive: true })
  if (body) {
    writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\n' + body + '\n')
    chmodSync(path.join(bin, 'gh'), 0o755)
  }
  return bin
}
const runOrder = (args, bin) => spawnSync(process.execPath, [path.join(SCRIPTS, 'order-rows.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, PATH: bin + path.delimiter + path.dirname(process.execPath) } })

test('order-rows: --prs 가 없으면 gh 로 읽어 쌓아 시작 가능을 낸다', () => {
  const bin = fakeGh('gh-open', "echo '[{\"number\":12,\"state\":\"OPEN\"}]'")
  const plan = planOf('o4.md', ['| A | 앞 | 일꾼 | — | 진행 — #12 CI 대기 |', '| B | 뒤 | 일꾼 | A | 대기 |'], '\n순서: A → B\n')
  const result = runOrder([plan, '--cpu-idle', '10', '--mem-free', '10'], bin)
  assert.match(result.stdout, /★ 앞 PR 열림 — 쌓아 시작 가능/)
  assert.equal(result.status, 1)
})

test('order-rows: 상태칸에 PR 번호가 없으면 gh 를 부르지 않는다', () => {
  const bin = fakeGh('gh-none')
  const plan = planOf('o5.md', ['| A | 앞 | 일꾼 | — | 진행 |', '| B | 뒤 | 일꾼 | A | 대기 |'], '\n순서: A → B\n')
  const result = runOrder([plan, '--cpu-idle', '10', '--mem-free', '10'], bin)
  assert.equal(result.stderr, '')
  assert.equal(result.status, 0)
})

test('order-rows: 핵심 경로에 일꾼이 없고 자원이 남으면 경고한다', () => {
  const workers = json('o3w.json', [{ name: 'side-chore', state: 'running' }])
  const result = run('order-rows.mjs', [orderPlan('o3.md'), '--workers', workers, '--cpu-idle', '80', '--mem-free', '70'])
  const lines = result.stdout.trim().split('\n')
  assert.match(lines[0], /핵심 경로 일꾼 없음 · 곁가지 일꾼 side-chore$/)
  assert.equal(lines.at(-1), '★ 핵심 경로에 일꾼이 없고 자원이 남는다')
  assert.equal(result.status, 1)
})

const ctx = (name, { status = '', decisions = '', inject = '', rows = ['| A | 앞 | 일꾼 | — | 끝남 |'] } = {}) => [
  '--status', put(name + '-s.md', status), '--plan', planOf(name + '-p.md', rows), '--inject', put(name + '-i.md', inject), '--decisions', put(name + '-d.md', decisions),
]

test('stale-context: 상태 머리가 병합된 PR 을 대기로 적으면 낸다', () => {
  const prs = json('c1.json', [{ number: 101, state: 'MERGED' }, { number: 102, state: 'OPEN' }])
  const result = run('stale-context.mjs', [...ctx('c1', { status: '지금 단계: #101 CI 대기\n다음 한 가지: #102 CI 대기\n' }), '--prs', prs])
  assert.equal(result.stdout.trim(), '상태 머리: #101 은 MERGED 인데 "지금 단계: #101 CI 대기"')
  assert.equal(result.status, 1)
})

test('stale-context: 바꿈 표시된 결정을 인용하는 지시 줄을 낸다', () => {
  const decisions = '## d2 · 2026-12-01 · 처음 정함\n본문\n## d5 · 2026-12-05 · d2·d3 바꿈\n본문\n'
  const inject = '## 지시\n- 이렇게 한다 (d2)\n- 저렇게 한다 (d4)\n## 다른 절\n- 무관 (d2)\n'
  const result = run('stale-context.mjs', ctx('c2', { decisions, inject }))
  assert.equal(result.stdout.trim(), '지시 줄 "이렇게 한다 (d2)" 의 d2 은 d5 이 바꿈')
  assert.equal(result.status, 1)
})

const askedPlan = { rows: ['| Q1 | 묻는 일 | 사람 | — | 정할 것 — 방식 |', '| Q1-2 | 다른 일 | 사람 | — | 정할 것 |', '| Z | 끝 | 일꾼 | — | 끝남 |'], decisions: '## d7 · 2026-12-08 · 방식 정함\nQ1 은 이렇게 한다.\n' }

test('stale-context: 정할 것 줄을 다룬 결정이 있으면 이미 정함으로 낸다', () => {
  const result = run('stale-context.mjs', ctx('c3', askedPlan))
  assert.equal(result.stdout.trim(), 'Q1: 상태칸이 "정할 것 — 방식" 인데 d7 이 다룸 — 읽고 상태칸을 고친다')
  assert.equal(result.status, 1)
})

const untitledPlan = { rows: ['| UX | 화면 | 사람 | — | 정할 것: 배치 |', '| Z | 끝 | 일꾼 | — | 끝남 |'], decisions: '## d6 · 2026-03-03\nUX 는 이렇게 한다.\n' }

test('stale-context: 제목 없는 결정 제목 줄도 읽는다', () => {
  const draft = put('draft-ux.md', ['제목', 'UX 배치를 어떻게 할까요?'].join('\n'))
  const result = run('stale-context.mjs', [...ctx('c5', untitledPlan), '--file', draft])
  assert.match(result.stdout, /^UX: 상태칸이 "정할 것: 배치" 인데 d6 이 다룸/m)
  assert.match(result.stdout, /^draft-ux\.md:2 이 이미 정한 UX 를 다시 묻는다$/m)
  assert.equal(result.status, 1)
})

test('stale-context: 초안이 이미 정한 줄을 물으면 낸다', () => {
  const draft = put('draft.md', ['제목', 'Q1 방식을 어떻게 할까요?', 'Q1-2 는 물어도 된다'].join('\n'))
  const result = run('stale-context.mjs', [...ctx('c4', askedPlan), '--file', draft])
  assert.match(result.stdout, /^draft\.md:2 이 이미 정한 Q1 를 다시 묻는다$/m)
  assert.doesNotMatch(result.stdout, /draft\.md:3/)
})

let treeSeq = 0
const treeRuns = (rows) => put('tr' + treeSeq++ + '.json', JSON.stringify(rows))

test('verify-cost --runs: 같은 트리 앞선 통과가 없으면 재사용 0 을 내지 않는다', () => {
  const runs = treeRuns([{ sha: 'aaaaaaaaaaaa', tree: 't1', outcome: 'passed', picked: 12, reused: 12 }, { sha: 'bbbbbbbbbbbb', tree: 't2', outcome: 'passed', picked: 12, reused: 0 }, { sha: 'dddddddddddd', tree: 't3', outcome: 'failed', picked: 12, reused: 0 }, { sha: 'eeeeeeeeeeee', tree: 't3', outcome: 'failed', picked: 12, reused: 0 }])
  const result = run('verify-cost.mjs', ['--runs', runs])
  assert.equal(result.stdout.trim(), '없음')
  assert.equal(result.status, 0)
  const bare = run('verify-cost.mjs', ['--runs', treeRuns([{ sha: 'aaaaaaaaaaaa', picked: 12, reused: 0 }])])
  assert.equal(bare.stdout.trim(), '관문 기록에 tree 칸이 없어 재사용 판정을 건너뜀')
  assert.equal(bare.status, 0)
})

test('verify-cost --runs: 같은 트리로 앞서 통과했는데 재사용 0 이면 낸다', () => {
  const runs = treeRuns([{ sha: 'cccccccccccc', tree: 't1', outcome: 'passed', picked: 12, reused: 12 }, { sha: 'aaaaaaaaaaaa', tree: 't1', outcome: 'passed', picked: 12, reused: 0 }])
  const result = run('verify-cost.mjs', ['--runs', runs])
  assert.equal(result.stdout.trim(), '관문 재사용 0/12: aaaaaaaaa · 같은 트리 앞선 통과 있음')
  assert.equal(result.status, 1)
})

test('verify-cost --transcript-stdin: verify-cost 자신을 부른 호출은 세지 않는다', () => {
  const now = new Date().toISOString()
  const call = (command) => JSON.stringify({ timestamp: now, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command } }] } })
  const transcript = [call('node verify-cost.mjs --hand "pnpm -F web run lint"'), call('pnpm -F web run lint')].join('\n')
  const result = run('verify-cost.mjs', ['--hand', 'pnpm -F \\S+ run lint', '--transcript-stdin', '--minutes', '10'], transcript)
  assert.match(result.stdout, /손으로 돌린 넓은 검사 호출 1개/)
})

test('stale-rows: 대기 확인 줄이 있는 줄은 선행 끝남 경고를 내지 않는다', () => {
  const rows = ['| A | 앞 | 일꾼 | — | 끝남 — 병합 |', '| B | 뒤 | 일꾼 | A | 대기 |']
  const prs = json('sr.json', [])
  const without = run('stale-rows.mjs', [planOf('sr1.md', rows), '--prs', prs])
  assert.match(without.stdout, /^B: 선행 A 모두 끝남인데/)
  const withCheck = run('stale-rows.mjs', [planOf('sr2.md', rows, '\n## 대기 확인\n- B: 사람\n'), '--prs', prs])
  assert.equal(withCheck.stdout.trim(), '없음')
})

test('stale-rows: 두 자리 PR 번호도 병합 여부를 대조한다', () => {
  const rows = ['| A | 일 | 일꾼 | — | 진행 — #12 CI 대기 |']
  const result = run('stale-rows.mjs', [planOf('sr3.md', rows), '--prs', json('sr3.json', [{ number: 12, state: 'MERGED' }])])
  assert.match(result.stdout, /^A: #12 는 MERGED 인데 상태칸이 "CI 대기"/m)
})
