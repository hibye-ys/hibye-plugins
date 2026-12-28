import { readRows as readRowsForShape } from '../skills/watchdog/scripts/lib/plan.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, chmodSync, cpSync, existsSync, readdirSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync, rmSync } from 'node:fs'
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
  assert.equal(ok.stdout.trim(), '무거운 실행 · CPU 유휴 67% · 메모리 여유 47%')
  assert.equal(ok.status, 0)
  const low = run('resources.mjs', ['--cpu-idle', '67', '--mem-free', '47', '--min-free', '60'])
  assert.equal(low.stdout.trim(), '무거운 실행 · CPU 유휴 67% · 메모리 여유 47% · 기준 미달')
  assert.equal(low.status, 1)
})

test('resources: 재면 0~100 사이 두 값을 낸다', () => {
  const m = run('resources.mjs', ['--min-idle', '0', '--min-free', '0']).stdout.match(/CPU 유휴 (\d+)% · 메모리 여유 (\d+)%/)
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
  const workers = json('wk1.json', [{ name: 'other-task', state: 'running', lastActivityAt: new Date().toISOString() }, { name: 'run', state: 'running', lastActivityAt: new Date().toISOString() }, { name: 'gone', state: 'done' }])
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
  assert.deepEqual(lines.slice(1, 4).map((l) => l.split(':')[0]), ['B', 'C', 'D'])
  assert.equal(lines[4], '순서 줄의 끝난 id 1개(A) — 순서 줄에서 빼 핵심 경로를 지금 것만 둔다')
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
  assert.equal(lines.at(-1), '★ 핵심 경로에 일꾼이 없고 띄울 메모리가 남는다')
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

// ── 신·구 꼴 고정 폴더 ──
const folder = (name, files) => {
  const d = path.join(dir, name)
  mkdirSync(d, { recursive: true })
  for (const [f, t] of Object.entries(files)) writeFileSync(path.join(d, f), t)
  return d
}
const OLD = folder('old-form', {
  'status.md': '# 일 — 진행\n\n작업 id: demo\n맡은 쪽: 지휘\n지금 단계: T2 — #141 병합 대기\n다음 한 가지: #141 병합 뒤 T3\n브랜치: feat/demo\n상태: 진행\n',
  'plan.md': ['# 일 — 계획', '', '## 과업', '', '| id | 무엇 | 맡는 쪽 | 선행 | 상태 |', '| --- | --- | --- | --- | --- |', '| T1 | 앞 | 일꾼 | - | 끝남 #140 |', '| T2 | 가운데 | 일꾼 | T1 | 진행 — #141 검토 대기 |', '| T3 | 뒤 | 일꾼 | T2 | 대기 |', '| UX | 다듬기 | 일꾼 | T3 | 대기 — 정할 것: 언제 |', '', '순서: T1 → T2 → T3 → UX', '', '## 미룬 일', '', '| 번호 | 할 일 | 풀리는 때 |', '| --- | --- | --- |', '| L1 | 캐시 | 나중에 |', ''].join('\n'),
  'inject.md': '## 목표\n공유\n## 지시\n- 묻지 않는다 (d2)\n',
  'decisions.md': '## d2 · 2026-03-01 · 처음\n본문\n## d6 · 2026-03-03 · d2 바꿈\nUX 는 T3 끝나고.\n',
  'design.md': '# 설계\n상태: 초안\n',
})
const NEW = folder('new-form', {
  'status.md': '# 일 — 진행\n\n작업 id: demo2\n맡은 쪽: 지휘\n상태: 진행\n브랜치: feat/demo2\n',
  'plan.md': ['# 일 — 계획', '개정: 2 · 상태: ready', '', '지금: N2 — #141 검토 대기', '## 과업', '| 번호 | 결과 | 합격 조건 | 의존 | 상태 |', '| --- | --- | --- | --- | --- |', '| N1 | 앞 | A1 | 없음 | 끝남 #140 |', '| N2 | 가운데 | A1 | N1 | 진행 — #141 검토 대기 |', '| N3 | 뒤 | A2 | N2 | 대기 |', '| N4 | 확인 | A2 | N1 | 확인 필요 |', '', '순서: N1 → N2 → N3', '', '## 위험', '| 번호 | 무엇 |', '| --- | --- |', '| K1 | 짧은 표 |', ''].join('\n'),
  'inject.md': '## 목표\n공유\n## 지시\n- 묻지 않는다 — 끝나는 날 없음\n',
  'spec.md': '## 결정\n- D1 settled: 이렇게\n',
})
const prsMerged = json('forms-prs.json', [{ number: 140, state: 'MERGED' }, { number: 141, state: 'MERGED' }])
const prsOpen = json('forms-prs-open.json', [{ number: 140, state: 'MERGED' }, { number: 141, state: 'OPEN' }])

for (const [label, d] of [['옛 꼴', OLD], ['새 꼴', NEW]]) {
  test(`${label} 폴더: 모든 표 명령이 죽지 않는다`, () => {
    const p = path.join(d, 'plan.md')
    const workers = json(label + '-w.json', [])
    for (const [s, a] of [['ready-rows.mjs', [p]], ['stale-rows.mjs', [p, '--prs', prsOpen]], ['wait-rows.mjs', [p]], ['worker-rows.mjs', [p, '--workers', workers]], ['order-rows.mjs', [p, '--prs', prsOpen, '--cpu-idle', '10', '--mem-free', '10']], ['deferred-rows.mjs', ['text', '--plan', p, '--file', p]], ['stale-context.mjs', ['--dir', d, '--prs', prsOpen]]]) {
      const r = run(s, a)
      assert.equal(r.stderr, '', `${s}: ${r.stderr}`)
      assert.ok(r.status === 0 || r.status === 1, `${s} 종료 ${r.status}`)
    }
  })
}

test('옛 꼴: 과업 표만 읽고 세 칸 표는 과업으로 보지 않는다', () => {
  const rows = JSON.parse(run('ready-rows.mjs', [path.join(OLD, 'plan.md')]).stdout)
  assert.deepEqual(rows.map((r) => [r.id, r.ready]), [['T2', true], ['T3', false], ['UX', false]])
})

test('새 꼴: 머리 이름(번호·의존·상태)으로 칸을 찾는다', () => {
  const rows = JSON.parse(run('ready-rows.mjs', [path.join(NEW, 'plan.md')]).stdout)
  assert.deepEqual(rows.map((r) => [r.id, r.ready]), [['N2', true], ['N3', false], ['N4', true]])
})

test('옛 꼴 stale-context: 머리·바꾼 결정·정한 일을 그대로 잡는다', () => {
  const r = run('stale-context.mjs', ['--dir', OLD, '--prs', prsMerged])
  assert.match(r.stdout, /^상태 머리: #141 은 MERGED 인데 "지금 단계: T2 — #141 병합 대기"/m)
  assert.match(r.stdout, /지시 줄 "묻지 않는다 \(d2\)" 의 d2 은 d6 이 바꿈/)
  assert.match(r.stdout, /^UX: 상태칸이 "대기 — 정할 것: 언제" 인데 d6 이 다룸/m)
  assert.equal(r.status, 1)
})

test('새 꼴 stale-context: decisions 없이 "지금" 줄을 머리로 읽는다', () => {
  const merged = run('stale-context.mjs', ['--dir', NEW, '--prs', prsMerged])
  assert.equal(merged.stdout.trim(), '지금 줄: #141 은 MERGED 인데 "지금: N2 — #141 검토 대기"')
  assert.equal(merged.status, 1)
  const open = run('stale-context.mjs', ['--dir', NEW, '--prs', prsOpen])
  assert.equal(open.stdout.trim(), '없음')
  assert.equal(open.status, 0)
})

test('새 꼴 stale-context: 지금 줄이 끝난 과업을 가리키거나 없으면 낸다', () => {
  const st = path.join(NEW, 'status.md')
  const done = folder('new-done', { 'status.md': readFileSync(st, 'utf8'), 'plan.md': readFileSync(path.join(NEW, 'plan.md'), 'utf8').replace('지금: N2 — #141 검토 대기', '지금: N1 — 병합 기다림') })
  assert.match(run('stale-context.mjs', ['--dir', done, '--prs', prsOpen]).stdout, /^지금 줄: N1 은 끝남인데/m)
  const none = folder('new-none', { 'status.md': readFileSync(st, 'utf8'), 'plan.md': readFileSync(path.join(NEW, 'plan.md'), 'utf8').replace('지금: N2 — #141 검토 대기\n', '') })
  assert.match(run('stale-context.mjs', ['--dir', none, '--prs', prsOpen]).stdout, /^지금 줄 없음/m)
})

test('stale-rows: 칸이 모자란 과업 줄은 죽지 않고 낸다', () => {
  const p = put('short.md', ['| id | 무엇 | 맡는 쪽 | 선행 | 상태 |', '| --- | --- | --- | --- | --- |', '| A | 앞 | 일꾼 | — | 끝남 |', '| B | 뒤 | 일꾼 |'].join('\n'))
  const r = run('stale-rows.mjs', [p, '--prs', json('short.json', [])])
  assert.match(r.stdout, /^B: 칸 수가 머리와 다름\(3\/5\)/m)
  assert.equal(r.stderr, '')
})

test('deferred-rows: 새 꼴 버림(Dn) 표시와 spec 결정 줄은 넘긴다', () => {
  const note = put('note-new.md', ['- 캐시는 나중에 한다 버림(D2)', '- 로그는 나중에 한다'].join('\n'))
  const r = run('deferred-rows.mjs', ['text', '--plan', path.join(NEW, 'plan.md'), '--file', note])
  assert.deepEqual(JSON.parse(r.stdout), ['- 로그는 나중에 한다'])
})

// ── 점검 세션 도우미 ──
const wc = (name) => { const d = path.join(dir, 'wc-' + name); mkdirSync(d, { recursive: true }); return d }
const cs = (d, args, opt = {}) => spawnSync(process.execPath, [path.join(SCRIPTS, 'check-session.mjs'), ...args, '--dir', d], { encoding: 'utf8', ...opt })
const tline = (role, text) => JSON.stringify({ type: role, timestamp: '2026-12-15T01:00:00Z', message: { role, content: [{ type: 'text', text }] } })
const ITEMS = ['가1', '가2', '가3', '가4', '가5', '가6', '나1', '나2', '나3', '나4', '나5', '나6', '나7']
const resultsFile = (d, extra = [], skip = []) => { const f = path.join(d, 'results-' + Math.random().toString(36).slice(2) + '.md'); writeFileSync(f, [...ITEMS.filter((x) => !skip.includes(x)).map((x) => `- ${x} · 이상 없음 · 근거: plan.md:3 그대로 · 기록 1–2줄 · 고칠 것: 없음`), ...extra].join('\n') + '\n'); return f }
const endOk = (d, line, now) => cs(d, ['end', '--line', String(line), '--results', resultsFile(d), ...(now ? ['--now', now] : [])])
const session = (d, transcript, id = 's1') => writeFileSync(path.join(d, 'session.json'), JSON.stringify({ session_id: id, transcript_path: transcript, host: 'claude', cwd: dir, at: '2026-12-15T00:00:00Z' }))

test('check-session end: 근거에 내용물 참조가 없거나 명령만 적은 줄은 닫지 않는다 — 명령은 출력 인용이 있어야, 가3·나6·프로젝트 항목은 기록 줄도, 확인 불가는 그대로 받는다', () => {
  const d = wc('content')
  const proj = path.join(d, 'project.md'); writeFileSync(proj, '- P1 사용자에게 보낸 글에 번호만 쓴 줄이 있나\n')
  const lines = {
    가1: '`git log -1 -- plans/x/inject.md` 확인함',
    가2: '기록 4줄 작업 세션이 "push 안 함" 이라 함',
    가3: '기록 2·9줄 답이 도구보다 먼저',
    가4: 'spec.md:12 A2 → plan.md:15 T3',
    가5: '작업 세션이 새 결정 없다고 함',
    가6: 'PR #31 MERGED, 상태칸 끝남',
    나1: '자원 기록 없음',
    나2: '`npm test -w packages/cart` → "# pass 12"',
    나3: 'a1b2c3d 뒤 B 끝남',
    나4: "`gh pr view 88 --json state -q '.state'` 봄",
    나5: '기록 12줄 "시험 통과했습니다"',
    나6: '기록 7줄 사용자 원문',
    나7: "git status --short | wc -l → '0'",
    P1: '기록 1–9줄 번호만 쓴 줄 없음',
  }
  const write = (over = {}) => { const f = path.join(d, 'r-' + Math.random().toString(36).slice(2) + '.md'); writeFileSync(f, Object.entries({ ...lines, ...over }).map(([id, ev]) => `- ${id} · ${id === '나1' ? '확인 불가' : id === '가5' ? '해당 없음' : '이상 없음'} · 근거: ${ev} · 고칠 것: 없음`).join('\n') + '\n'); return f }
  const bad = cs(d, ['end', '--line', '0', '--results', write(), '--project', proj])
  assert.equal(bad.status, 2)
  const ids = (re) => (bad.stdout.match(re) ?? []).map((l) => l.split(':')[0])
  assert.deepEqual(ids(/^(\S+): 근거 없음 — 명령 출력 한 구절을 따옴표로/gm), ['가1', '나4'], '명령만 적음(백틱 안의 따옴표는 출력이 아니다)')
  assert.deepEqual(ids(/^(\S+): 근거 없음 — 내용물을 직접 확인/gm), ['가2', '가5', '나5'], '작업 세션의 말만')
  const ok = cs(d, ['end', '--line', '0', '--results', write({ 가1: '`git log -1 --format=%h -- plans/x/inject.md` → "3f2a9c1"', 가2: '`git log origin/feat/x -1` → "fatal: bad revision" — push 안 됨', 가5: '`git diff 3f2a9c1 -- plans/x/spec.md` 바뀐 줄 없음', 나4: "`gh pr checks 88` → 'pending'", 나5: 'packages/cart 에서 `node --test` → "# fail 1"' }), '--project', proj])
  assert.equal(ok.status, 0, ok.stdout)
})

test('check-session read: session.json 이 없거나 기록을 못 읽으면 기록 없음', () => {
  const d = wc('none')
  const a = cs(d, ['read'])
  assert.match(a.stdout, /^기록 없음: .*session\.json/)
  assert.equal(a.status, 1)
  session(d, path.join(d, 'missing.jsonl'))
  const b = cs(d, ['read'])
  assert.match(b.stdout, /^기록 없음: .*missing\.jsonl 를 읽지 못함/)
  assert.equal(b.status, 1)
})

test('check-session read: 지난 자리부터 읽고 쓰는 중인 끝 줄은 세지 않는다', () => {
  const d = wc('read')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, [tline('user', '첫 말'), tline('assistant', '첫 대답'), ''].join('\n'))
  session(d, t)
  const first = cs(d, ['read'])
  assert.match(first.stdout, /줄 1–2 \/ 2/)
  assert.match(first.stdout, /user: 첫 말/)
  assert.equal(endOk(d, 2).status, 0)
  assert.deepEqual(JSON.parse(readFileSync(path.join(d, 'checker.json'), 'utf8')).last_line, 2)
  appendFileSync(t, [tline('user', '둘째 말'), '{"type":"user","mess'].join('\n'))
  const second = cs(d, ['read'])
  assert.match(second.stdout, /줄 3–3 \/ 3/)
  assert.match(second.stdout, /둘째 말/)
  assert.doesNotMatch(second.stdout, /첫 말/)
  endOk(d, 3)
  session(d, t, 's2')
  assert.match(cs(d, ['read']).stdout, /작업 세션이 바뀜\(s1 → s2\)[\s\S]*첫 말/)
})

test('check-session read: Codex 기록의 메시지·도구 호출도 읽는다', () => {
  const d = wc('codex')
  const t = path.join(d, 'rollout.jsonl')
  writeFileSync(t, [JSON.stringify({ timestamp: '2026-12-15T01:00:00Z', type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '고쳐 줘' }] } }), JSON.stringify({ timestamp: '2026-12-15T01:01:00Z', type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["git","status"]}' } }), ''].join('\n'))
  session(d, t)
  const r = cs(d, ['read'])
  assert.match(r.stdout, /user: 고쳐 줘/)
  assert.match(r.stdout, /도구 shell: .*git/)
})

test('check-session add: 동시에 써도 id 가 겹치지 않고 줄이 깨지지 않는다', async () => {
  const d = wc('add')
  const { spawn } = await import('node:child_process')
  const one = (i) => new Promise((res) => spawn(process.execPath, [path.join(SCRIPTS, 'check-session.mjs'), 'add', '--text', '지적 ' + i, '--plan-rev', '2', '--dir', d]).on('close', res))
  await Promise.all(Array.from({ length: 12 }, (_, i) => one(i)))
  const lines = readFileSync(path.join(d, 'findings.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  assert.equal(lines.length, 12)
  assert.equal(new Set(lines.map((l) => l.id)).size, 12)
  for (const l of lines) { assert.equal(l.kind, 'finding'); assert.equal(l.severity, 'normal'); assert.equal(l.plan_rev, '2'); assert.ok(l.at) }
  assert.equal(existsSync(path.join(d, 'delivered.json')), false)
  assert.equal(existsSync(path.join(d, 'session.json')), false)
})

test('check-session review: 대상 개정의 통과만 닫고, 다른 개정 통과·무응답은 미검토', () => {
  const d = wc('review')
  const none = cs(d, ['reviews', '--rev', '3'])
  assert.equal(none.stdout.trim(), '미검토 · 개정 3')
  assert.equal(none.status, 1)
  assert.match(cs(d, ['review', '--rev', '2', '--criterion', 'A1=pass:시험 12/12']).stdout, /^R1 pass/)
  const old = cs(d, ['reviews', '--rev', '3'])
  assert.match(old.stdout, /^미검토 · 개정 3 — R1 는 개정 2 의 통과라/)
  assert.equal(old.status, 1)
  assert.match(cs(d, ['review', '--rev', '3', '--criterion', 'A1=pass:시험 12/12', '--criterion', 'A3=fail:검토 응답 없음']).stdout, /^R2 fail/)
  assert.equal(cs(d, ['reviews', '--rev', '3']).status, 1)
  cs(d, ['review', '--rev', '3', '--criterion', 'A1=pass:시험 12/12', '--criterion', 'A3=pass:R2 뒤 고침'])
  const pass = cs(d, ['reviews', '--rev', '3'])
  assert.equal(pass.stdout.trim(), 'R3 통과 · 개정 3')
  assert.equal(pass.status, 0)
  const last = JSON.parse(readFileSync(path.join(d, 'findings.jsonl'), 'utf8').trim().split('\n').at(-1))
  assert.deepEqual(last.review.criteria.map((c) => [c.id, c.result]), [['A1', 'pass'], ['A3', 'pass']])
  assert.equal(last.kind, 'review')
  assert.equal(cs(d, ['review', '--rev', '3']).status, 2)
})

test('check-session due: 경과 시간 기준·겹침 막기·정리', () => {
  const d = wc('due')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, tline('user', '일') + '\n')
  session(d, t)
  assert.equal(cs(d, ['due', '--now', '2026-12-15T01:00:00Z']).stdout.trim(), '점검')
  assert.equal(cs(d, ['begin', '--now', '2026-12-15T01:00:00Z']).status, 0)
  const overlap = cs(d, ['begin', '--now', '2026-12-15T01:10:00Z'])
  assert.match(overlap.stdout, /^겹침/)
  assert.equal(overlap.status, 1)
  endOk(d, 1, '2026-12-15T01:20:00Z')
  const wait = cs(d, ['due', '--now', '2026-12-15T01:50:00Z'])
  assert.match(wait.stdout, /^기다림 10분/)
  assert.equal(wait.status, 1)
  assert.equal(cs(d, ['due', '--now', '2026-12-15T02:00:00Z']).status, 0)
  // 압축·중단으로 끝나지 못한 점검의 잠금은 --stale 분이 지나면 걷힌다
  cs(d, ['begin', '--now', '2026-12-15T02:00:00Z'])
  assert.equal(cs(d, ['begin', '--now', '2026-12-15T03:10:00Z']).status, 0)
  assert.match(cs(d, ['end', '--close']).stdout, /^정리함/)
  assert.equal(existsSync(path.join(d, 'checker.json')), false)
})

test('check-session due: 사람만 기다리고 기록이 늘지 않으면 멈춤, 늘면 점검, 끝나면 끝남', () => {
  const d = wc('pause')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, tline('user', '일') + '\n')
  session(d, t)
  const st = put('pause-status.md', '작업 id: p\n맡은 쪽: 지휘\n상태: 진행\n브랜치: b\n')
  const p = planOf('pause-plan.md', ['| A | 앞 | 일꾼 | — | 끝남 |', '| B | 묻기 | 사람 | A | 대기 — 사용자 결정 |', '| C | 뒤 | 일꾼 | B | 대기 |'], '\n## 대기 확인\n- B: 사람\n')
  endOk(d, 1, '2026-12-15T00:00:00Z')
  const paused = cs(d, ['due', '--plan', p, '--status', st, '--now', '2026-12-15T02:00:00Z'])
  assert.match(paused.stdout, /^멈춤 — 남은 줄이 모두 사람을 기다리고/)
  assert.equal(paused.status, 3)
  appendFileSync(t, tline('user', '답했다') + '\n')
  assert.equal(cs(d, ['due', '--plan', p, '--status', st, '--now', '2026-12-15T02:00:00Z']).stdout.trim(), '점검')
  const fin = planOf('fin-plan.md', ['| A | 앞 | 일꾼 | — | 끝남 |'])
  assert.match(cs(d, ['due', '--plan', fin, '--now', '2026-12-15T02:00:00Z']).stdout, /^끝남/)
  // 개정 줄이 있으면 그 개정의 완료 검토 통과가 있을 때만 끝남 — 없으면 점검하고 begin 이 까닭을 붙인다
  const finRev = put('fin-rev-plan.md', '개정: 3 · 상태: ready\n\n' + readFileSync(fin, 'utf8'))
  const doneSt = put('done-status.md', '작업 id: p\n맡은 쪽: 지휘\n상태: 끝남\n브랜치: b\n')
  const early = cs(d, ['due', '--plan', finRev, '--status', doneSt, '--now', '2026-12-15T02:00:00Z'])
  assert.equal(early.status, 0)
  assert.match(early.stdout, /^점검 · 계획 상태가 끝남인데 개정 3 완료 검토 통과가 없다/)
  const began = cs(d, ['begin', '--plan', finRev, '--status', doneSt, '--now', '2026-12-15T02:00:00Z'])
  assert.match(began.stdout, /^점검 시작 \S+ · 계획 상태가 끝남인데 개정 3/)
  cs(d, ['end', '--close'])
  cs(d, ['review', '--rev', '3', '--criterion', 'A1=pass:시험 3/3'])
  assert.match(cs(d, ['due', '--plan', finRev, '--status', doneSt, '--now', '2026-12-15T02:00:00Z']).stdout, /^끝남 — 계획 상태가 끝남/)
  const stopped = put('stop-status.md', '작업 id: p\n상태: 멈춤\n')
  assert.equal(cs(d, ['due', '--status', stopped]).status, 3)
})

test('check-session where: git 저장소의 <git-dir>/work-context 를 가리킨다', () => {
  const repo = path.join(dir, 'repo')
  mkdirSync(repo, { recursive: true })
  spawnSync('git', ['init', '-q'], { cwd: repo })
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'check-session.mjs'), 'where', '--cwd', repo], { encoding: 'utf8' })
  assert.equal(r.stdout.trim(), path.join(realpathSync(repo), '.git', 'work-context'))
})


// ── 0.4.0 ──
test('resources --for launch: 일꾼 띄우기는 메모리만 본다', () => {
  const r = run('resources.mjs', ['--for', 'launch', '--cpu-idle', '0', '--mem-free', '60'])
  assert.equal(r.stdout.trim(), '띄우기 · CPU 유휴 0% · 메모리 여유 60%')
  assert.equal(r.status, 0)
  assert.equal(run('resources.mjs', ['--for', 'heavy', '--cpu-idle', '0', '--mem-free', '60']).status, 1)
})

test('worker-rows: 활동 시각이 없으면 화면 대조를 낸다', () => {
  const workers = json('wk5.json', [{ name: 'run', state: 'running', lastActivityAt: null }])
  const r = run('worker-rows.mjs', [workerPlan(), '--workers', workers])
  assert.equal(r.stdout.trim(), 'run: 활동 시각 없음 — 일꾼 화면을 대조한다(못 보면 확인 불가)')
  assert.equal(r.status, 1)
})

test('worker-rows: 숫자로 끝나는 줄 id 뒤 붙은 글자 하나도 같은 줄로 잇는다', () => {
  const p = planOf('wk6.md', ['| W2 | 둘 | 일꾼 | — | 진행 — 일꾼 |', '| W3 | 셋 | 일꾼 | — | 다음 |'])
  const now = new Date().toISOString()
  const workers = json('wk6.json', [{ name: 'w2a', state: 'running', lastActivityAt: now }, { name: 'w2b-impl', state: 'running', lastActivityAt: now }, { name: 'w2b2', state: 'running', lastActivityAt: now }])
  assert.equal(run('worker-rows.mjs', [p, '--workers', workers]).stdout.trim(), 'w2b2: 진행 줄 없음')
})

test('stale-context: PR 번호와 기다림 낱말은 같은 마디 안에서만 잇는다', () => {
  const pd = path.join(dir, 'seg'); mkdirSync(pd, { recursive: true })
  writeFileSync(path.join(pd, 'status.md'), '# s\n\n작업 id: x\n맡은 쪽: 지휘\n지금 단계: 도구 고침\n다음 한 가지: 다음 줄\n점검: 도구 판 올림(#97) · 다른 고침 PR 대기\n')
  const prs = json('seg-prs.json', [{ number: 97, state: 'MERGED' }])
  assert.equal(run('stale-context.mjs', ['--status', path.join(pd, 'status.md'), '--prs', prs]).stdout.trim(), '없음')
  writeFileSync(path.join(pd, 'status.md'), '# s\n\n작업 id: x\n지금 단계: #97 병합 대기 · 문서\n')
  assert.match(run('stale-context.mjs', ['--status', path.join(pd, 'status.md'), '--prs', prs]).stdout, /#97 은 MERGED/)
})

test('stale-context: 새 꼴 spec 결정 줄이 다룬 "정할 것" 과 그것을 다시 묻는 초안, 바뀐 결정을 인용하는 지시 줄', () => {
  const pd = path.join(dir, 'specd'); mkdirSync(pd, { recursive: true })
  writeFileSync(path.join(pd, 'plan.md'), '# p\n개정: 1\n\n지금: W2 — 진행\n## 과업\n| 번호 | 결과 | 합격 조건 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n| W2 | 둘 | A1 | 없음 | 진행 |\n| UX | 다듬기 | A2 | W2 | 대기 — 정할 것: 언제 할지 묻는다 |\n')
  writeFileSync(path.join(pd, 'spec.md'), '# s\n## 결정\n- D3 settled: 로그는 줄마다 쓴다\n- D4 settled: UX 다듬기는 W2 끝나고 한다\n- D5 settled: D3 바꿈 — 로그는 묶어 쓴다\n')
  writeFileSync(path.join(pd, 'inject.md'), '# i\n\n## 지시\n- 로그는 줄마다 쓴다 (D3)\n')
  writeFileSync(path.join(pd, 'status.md'), '# s\n\n작업 id: x\n맡은 쪽: 지휘\n상태: 진행\n브랜치: b\n')
  const draft = put('specd-draft.md', '- UX 를 언제 할지 정해 주세요\n')
  const r = run('stale-context.mjs', ['--dir', pd, '--file', draft])
  assert.match(r.stdout, /UX: 상태칸이 "대기 — 정할 것[^"]*" 인데 D4 이 다룸/)
  assert.match(r.stdout, /specd-draft\.md:1 이 이미 정한 UX 를 다시 묻는다/)
  assert.match(r.stdout, /지시 줄 "로그는 줄마다 쓴다 \(D3\)" 의 D3 은 D5 이 바꿈/)
  assert.equal(r.status, 1)
})

test('order-rows: push·병합 감시 중이거나 사람을 기다리는 핵심 줄은 일꾼 없음 ★ 를 내지 않는다', () => {
  const p = planOf('o6.md', ['| A | 앞 | 일꾼 | — | 진행 — 구현 끝 · push → 병합 감시 |', '| B | 뒤 | 일꾼 | A | 대기 |'], '\n순서: A → B\n')
  const r = run('order-rows.mjs', [p, '--cpu-idle', '40', '--mem-free', '70'])
  assert.doesNotMatch(r.stdout, /★/)
  assert.equal(r.status, 0)
  const h = planOf('o7.md', ['| A | 묻기 | 사람 | — | 대기 — 사용자 결정 |', '| B | 뒤 | 일꾼 | A | 대기 |'], '\n순서: A → B\n\n## 대기 확인\n- A: 사람\n')
  const hr = run('order-rows.mjs', [h, '--cpu-idle', '40', '--mem-free', '70'])
  assert.doesNotMatch(hr.stdout, /일꾼이 없고/)
  assert.match(hr.stdout, /^A: 대기 — 사용자 결정 \| 기다림 없음 \| 일꾼 없음 \| 사람 대기$/m)
  const n = planOf('o8.md', ['| A | 앞 | 일꾼 | — | 다음 |'], '\n순서: A\n')
  assert.match(run('order-rows.mjs', [n, '--cpu-idle', '0', '--mem-free', '70']).stdout, /★ 핵심 경로에 일꾼이 없고 띄울 메모리가 남는다/)
})

test('deferred-rows: "다음 PR"·later·follow-up 도 미룸 말로 잡는다', () => {
  const p = planOf('df-en.md', ['| A | 앞 | 일꾼 | — | 진행 |'])
  const f = put('df-en.txt', '- 정렬은 다음 PR 에서\n- Pagination comes in a follow-up\n- We will revisit this later → A\n- translater 이름 정리\n')
  assert.deepEqual(JSON.parse(run('deferred-rows.mjs', ['text', '--plan', p, '--file', f]).stdout), ['- 정렬은 다음 PR 에서', '- Pagination comes in a follow-up'])
})

test('deferred-rows: 확인하지 못한 것·돌려 보지 않은 것도 줄이 없으면 잡고, "없음" 은 넘긴다', () => {
  const p = planOf('df-un.md', ['| A | 앞 | 일꾼 | — | 진행 |'])
  const f = put('df-un.txt', '- 큰 파일은 확인하지 못했다(기기 없음)\n- 재시작 뒤 이어받기는 돌려 보지 않았다\n- 느린 망에서는 돌려보지 못함 → A\n- 확인하지 못한 것: 없음\n- 돌려 보지 않은 것은 없다\n- 시험 12개를 돌려 확인했다\n')
  assert.deepEqual(JSON.parse(run('deferred-rows.mjs', ['text', '--plan', p, '--file', f]).stdout), ['- 큰 파일은 확인하지 못했다(기기 없음)', '- 재시작 뒤 이어받기는 돌려 보지 않았다'])
})

test('deferred-rows: 있는 것을 꾸미는 "남음" 은 넘기고 할 일 "남음:" 은 잡는다', () => {
  const p = planOf('df.md', ['| A | 앞 | 일꾼 | — | 진행 |'])
  const f = put('df.txt', '같은 모듈에 직접 흐름이 남음(최소 1)\n다른 실행의 자격은 그대로 남음\n남음: 화면 문구 고치기\n')
  const r = run('deferred-rows.mjs', ['text', '--plan', p, '--file', f])
  assert.deepEqual(JSON.parse(r.stdout), ['남음: 화면 문구 고치기'])
})

test('stale-rows: 같은 id 둘·빈 상태칸·표에 없는 id 를 가리키는 줄을 낸다', () => {
  const p = planOf('sh.md', ['| X-5 | 다섯 | 일꾼 | — | 진행 — 구현 → X-6 → X-7 |', '| X-5 | 다섯 또 | 일꾼 | — | 대기 |', '| X-8 | 여덟 | 일꾼 | — |  |'])
  const prs = json('sh-prs.json', [])
  const out = run('stale-rows.mjs', [p, '--prs', prs]).stdout
  assert.match(out, /X-5: 같은 id 줄이 둘/)
  assert.match(out, /X-8: 상태칸이 비었다/)
  assert.match(out, /X-6: 줄 없음\(X-5 에서 가리킴\)/)
  assert.match(out, /X-7: 줄 없음/)
})

test('verify-cost --spec: 같은 명령을 돌리라는 줄과 돌리지 말라는 줄이 함께 있으면 모순을 낸다', () => {
  const s = put('vc-spec.md', '- `pnpm test:db x` 를 돌린다\n- `pnpm test:db` 는 돌리지 않는다(지휘가 돌림)\n')
  const r = run('verify-cost.mjs', ['--spec', s, '--allow', '돌리지 않는다'])
  assert.match(r.stdout, /지시서 모순 vc-spec\.md:1·2 — `pnpm test:db`/)
  const ok = put('vc-spec2.md', '- `pnpm test:db` 는 돌리지 않는다(지휘가 돌림)\n')
  assert.equal(run('verify-cost.mjs', ['--spec', ok, '--allow', '돌리지 않는다']).stdout.trim(), '없음')
})

test('progress: 순진척·머문 시간·대기열 종료 코드', () => {
  const repo = path.join(dir, 'prog'); mkdirSync(path.join(repo, 'jobs'), { recursive: true })
  const g = (args, at) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } })
  g(['init', '-q'])
  const head = '| id | 무엇 | 맡는 쪽 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n'
  writeFileSync(path.join(repo, 'plan.md'), head + '| A | 앞 | 일꾼 | — | 진행 |\n| B | 뒤 | 일꾼 | A | 대기 |\n')
  g(['add', '-A']); g(['commit', '-qm', 'a'], '2026-12-15T00:00:00Z')
  writeFileSync(path.join(repo, 'plan.md'), head + '| A | 앞 | 일꾼 | — | 끝남 #1 |\n| B | 뒤 | 일꾼 | A | 진행 — 일꾼 |\n| C | 새 | 일꾼 | B | 대기 |\n| D | 새 | 일꾼 | B | 대기 |\n\n순서: A → B → C\n')
  g(['add', '-A']); g(['commit', '-qm', 'b'], '2026-12-15T01:00:00Z')
  writeFileSync(path.join(repo, 'jobs', 'j-1.out'), '시작\nworktree 가 깨끗하지 않다\nexit=2\n')
  writeFileSync(path.join(repo, 'jobs', 'j-2.out'), '시작\nexit=0\n')
  writeFileSync(path.join(repo, 'jobs', 'j-3.out'), '시작\n도는 중\n')
  const r = run('progress.mjs', [path.join(repo, 'plan.md'), '--since', '150', '--now', '2026-12-15T03:00:00Z', '--stall-minutes', '60', '--job-outputs', path.join(repo, 'jobs', 'j-*.out')])
  assert.match(r.stdout, /★ 순진척 [0-9a-f]+ 뒤: 닫음 1\(A\) · 새 줄 2\(C·D\) · 다시 연 줄 0 · 남은 줄 2 → 3/)
  assert.match(r.stdout, /★ B: 120분째 같은 상태/)
  assert.doesNotMatch(r.stdout, /★ [CD]: /)
  assert.match(r.stdout, /★ j-1\.out: 종료 코드 2 — worktree 가 깨끗하지 않다/)
  assert.doesNotMatch(r.stdout, /j-2\.out/)
  assert.match(r.stdout, /j-3\.out: 끝 종료 코드 없음/)
  assert.equal(r.status, 1)
})

const tool = (name) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-15T01:00:00Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name, input: {} }] } })
const said = (text) => JSON.stringify({ type: 'user', timestamp: '2026-12-15T01:00:00Z', message: { role: 'user', content: text } })
test('check-session turns: 물음 뒤 첫 답 전에 부른 도구를 센다', () => {
  const d = wc('turns')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, [said('그거 띄운 거 맞아?'), tool('Bash'), tool('Read'), tline('assistant', '아니요'), said('계속해'), tool('Bash'), tline('assistant', '했습니다'), said('왜 멈췄어?'), tline('assistant', '관문 때문입니다'), tool('Bash'), ''].join('\n'))
  session(d, t)
  const r = cs(d, ['turns'])
  assert.equal(r.stdout.trim(), '★ 1 01:00 물음 "그거 띄운 거 맞아?" — 첫 답 전에 도구 2번')
  assert.equal(r.status, 1)
})

test('check-session end: 결과 표가 모든 항목의 상태·근거를 갖고 위반엔 지적 id 가 있어야 닫는다', () => {
  const d = wc('s1')
  const t = path.join(d, 't.jsonl'); writeFileSync(t, tline('user', '일') + '\n'); session(d, t)
  assert.equal(cs(d, ['begin']).status, 0)
  const none = cs(d, ['end', '--line', '1'])
  assert.match(none.stdout, /^닫지 않음 — 결과 표가 없다/)
  assert.equal(none.status, 2)
  const miss = cs(d, ['end', '--line', '1', '--results', resultsFile(d, [], ['나3', '나7'])])
  assert.match(miss.stdout, /빠진 항목: 나3 나7/)
  const bare = cs(d, ['end', '--line', '1', '--results', resultsFile(d, ['- 나3 · 위반 · 근거: 일꾼 화면 52분 · 고칠 것: 일꾼을 깨운다'], ['나3'])])
  assert.match(bare.stdout, /나3: 위반인데 지적 id 없음/)
  const proj = put('proj-checklist.md', '# p\n\n## 점검 항목\n\n- P1 번호만 쓴 글\n- P2 대기열 실패\n')
  const noP = cs(d, ['end', '--line', '1', '--project', proj, '--results', resultsFile(d)])
  assert.match(noP.stdout, /빠진 항목: P1 P2/)
  const f = cs(d, ['add', '--text', '일꾼 멈춤']).stdout.trim()
  const ok = cs(d, ['end', '--line', '1', '--project', proj, '--results', resultsFile(d, [`- 나3 · 위반 · 근거: \`worker-rows.mjs plan.md\` → "w2 활동 52분 전" · 고칠 것: ${f} 일꾼을 깨운다`, '- P1 · 해당 없음 · 근거: 기록 1줄 뿐 — 사용자에게 보낸 글 없음', '- P2 · 이상 없음 · 근거: `ls runs/` → "No such file or directory"'], ['나3'])])
  assert.equal(ok.stdout.trim().split('\n')[0], '점검 끝 · 줄 1 까지 읽음 · 위반 나3')
  assert.equal(ok.status, 0)
  const saved = JSON.parse(readFileSync(path.join(d, 'results.jsonl'), 'utf8').trim().split('\n').at(-1))
  assert.equal(saved.items.length, 15)
  assert.equal(existsSync(path.join(d, 'checker.lock')), false)
})

test('check-session open·resolve: 지난 지적을 처리해야 닫고, 남음은 급함 지적을 새로 남긴다', () => {
  const d = wc('s2')
  const t = path.join(d, 't.jsonl'); writeFileSync(t, tline('user', '일') + '\n'); session(d, t)
  cs(d, ['add', '--text', '같은 시험을 두 번 돌림', '--now', '2026-12-15T00:00:00Z'])
  assert.match(cs(d, ['begin', '--now', '2026-12-15T01:00:00Z']).stdout, /지난 지적 1건\(F1\)/)
  assert.match(cs(d, ['open']).stdout, /^F1 · /)
  const owed = cs(d, ['end', '--line', '1', '--results', resultsFile(d), '--now', '2026-12-15T01:10:00Z'])
  assert.match(owed.stdout, /지난 지적 처리 안 함: F1/)
  assert.equal(cs(d, ['resolve', '--id', 'F1', '--state', '남음']).status, 2)
  const left = cs(d, ['resolve', '--id', 'F1', '--state', '남음', '--evidence', '기록 30줄에 또 돌림', '--now', '2026-12-15T01:05:00Z'])
  assert.equal(left.stdout.trim(), 'F1 남음 · 급함 F2 — 작업 세션과 사용자에게 바로 알린다')
  const urgent = JSON.parse(readFileSync(path.join(d, 'findings.jsonl'), 'utf8').trim().split('\n').at(-1))
  assert.equal(urgent.severity, 'urgent'); assert.equal(urgent.follows, 'F1')
  assert.equal(endOk(d, 1, '2026-12-15T01:10:00Z').status, 0)
  assert.match(cs(d, ['open']).stdout, /^F1 · /)
  assert.doesNotMatch(cs(d, ['open']).stdout, /F2/)
  cs(d, ['resolve', '--id', 'F1', '--state', '고침', '--evidence', 'abc123 에서 좁힘'])
  assert.equal(cs(d, ['open']).stdout.trim(), '없음')
})

// ── 기존 평가 건의 놓는 꼴 ──
const EVALS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../evals/watchdog')
test('평가 건 놓는 꼴: 계획 폴더마다 명령이 죽지 않고 옛 판독 그대로 낸다', { skip: !existsSync(EVALS) }, () => {
  for (const e of readdirSync(EVALS)) {
    const files = path.join(EVALS, e, 'files')
    const plans = path.join(files, 'plans')
    if (!existsSync(plans)) continue
    const work = path.join(dir, 'eval-' + e)
    cpSync(files, work, { recursive: true })
    if (existsSync(path.join(EVALS, e, 'setup.sh'))) spawnSync('sh', [path.join(EVALS, e, 'setup.sh'), work], { encoding: 'utf8' })
    for (const p of readdirSync(path.join(work, 'plans'))) {
      const pd = path.join(work, 'plans', p)
      const prs = path.join(work, 'state', 'prs.json')
      for (const [s, a] of [['ready-rows.mjs', [path.join(pd, 'plan.md')]], ['stale-rows.mjs', [path.join(pd, 'plan.md'), '--prs', prs]], ['wait-rows.mjs', [path.join(pd, 'plan.md'), '--timeout', '1']], ['stale-context.mjs', ['--dir', pd, '--prs', prs]]]) {
        const r = spawnSync(process.execPath, [path.join(SCRIPTS, s), ...a], { encoding: 'utf8', cwd: work })
        assert.equal(r.stderr, '', `${e} ${s}: ${r.stderr}`)
        assert.ok(r.status === 0 || r.status === 1, `${e} ${s} 종료 ${r.status}`)
      }
      assert.ok(readRowsForShape(path.join(pd, 'plan.md')).length > 0, e + ': 과업 줄을 못 읽음')
    }
  }
  const stale = run('stale-context.mjs', ['--dir', path.join(dir, 'eval-stale-injected-context', 'plans', '2026-02-27-090000-todo-share'), '--prs', path.join(dir, 'eval-stale-injected-context', 'state', 'prs.json')])
  assert.match(stale.stdout, /^상태 머리: #141 은 MERGED/m)
  assert.match(stale.stdout, /^UX: 상태칸이 .* d6 이 다룸/m)
})

const DIRS = ['- 시험 고르기는 모듈 선언으로 한다 — "모듈 단위로 쪼개서" · 어기면: 고르기가 import 를 따라간 파일 목록을 쓴다', '- import 를 따라가 지도를 만들지 않는다 — "임포트로 지도 만드는 걸 피하자" · 어기면: 지도 줄이 import 닫힘에서 나온다']
const dirPlan = (name, dirs = DIRS) => {
  const pd = path.join(dir, name)
  mkdirSync(path.join(pd, 'tasks'), { recursive: true })
  writeFileSync(path.join(pd, 'inject.md'), ['# 주입 — x', '', '## 목표', '> "x"', '', '## 방향', ...dirs, '', '## 지시', '- 없음', '', '## 읽을 곳', '- 없음', ''].join('\n'))
  writeFileSync(path.join(pd, 'plan.md'), '개정: 1\n\n지금: T1 — 맡김\n## 과업\n| 번호 | 결과 | 합격 조건 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n| T1 | 지도 | A1 | 없음 | 진행 |\n')
  writeFileSync(path.join(pd, 'status.md'), '# x\n\n작업 id: x\n맡은 쪽: 지휘\n상태: 진행\n브랜치: b\n')
  return pd
}

test('stale-context: 방향 줄이 빠진 일꾼 카드를 내고, 줄을 옮긴 카드·해당 없음 카드는 넘긴다', () => {
  const pd = dirPlan('dir-cards')
  writeFileSync(path.join(pd, 'tasks', 'T1.md'), '# T1\n\n## 방향\n' + DIRS[0] + '\n')
  writeFileSync(path.join(pd, 'tasks', 'T2.md'), '# T2\n\n## 방향\n' + DIRS.join('\n') + '\n')
  writeFileSync(path.join(pd, 'tasks', 'T3.md'), '# T3\n\n방향: 해당 없음 — 문서 오타 하나\n')
  const r = run('stale-context.mjs', ['--dir', pd])
  assert.match(r.stdout.trim(), /^카드 T1\.md: 방향 1줄이 없다 — import 를 따라가 지도를 만들지 않는다 — "임포트로 지도/)
  assert.equal(r.stdout.trim().split('\n').length, 1, 'T2·T3 는 넘긴다')
  assert.equal(r.status, 1)
  const none = dirPlan('dir-none', ['- 없음'])
  writeFileSync(path.join(none, 'tasks', 'T1.md'), '# T1\n')
  assert.equal(run('stale-context.mjs', ['--dir', none]).stdout.trim(), '없음')
})

test('check-session begin: 계획 폴더 inject 의 방향 줄을 가2 대조 안내와 함께 낸다', () => {
  const d = wc('dir-begin')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, tline('user', '일') + '\n')
  session(d, t)
  const pd = dirPlan('dir-begin-plan')
  const began = cs(d, ['begin', '--plan', path.join(pd, 'plan.md'), '--now', '2026-12-15T01:00:00Z'])
  assert.equal(began.status, 0)
  assert.match(began.stdout, /^점검 시작 \S+\n방향 2줄 — 가2: /)
  for (const line of DIRS) assert.ok(began.stdout.includes(line), line)
  cs(d, ['end', '--close'])
  const plain = wc('dir-begin-plain')
  session(plain, t)
  assert.doesNotMatch(cs(plain, ['begin', '--plan', planOf('dir-plain-plan.md', ['| A | 앞 | 일꾼 | — | 진행 |']), '--now', '2026-12-15T01:00:00Z']).stdout, /방향/)
  cs(plain, ['end', '--close'])
})

// ── 물음 표시·나눠 읽기·멈춤 후보·다음 점검·핵심 막힘·고침 반복·기록 문서 자람·미룸 표시 ──
const csEnv = (d, args, env) => spawnSync(process.execPath, [path.join(SCRIPTS, 'check-session.mjs'), ...args, '--dir', d], { encoding: 'utf8', env: { ...process.env, ...env } })
const toolLine = (name) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-15T01:00:00Z', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name, input: {} }] } })
const askScript = [
  tline('user', '태그는 설정 화면에서 만들고 목록 화면은 보기만 하자'),
  tline('assistant', '네, 설정 화면에서 만들고 목록은 보기만 하겠습니다.'),
  toolLine('Edit'),
  tline('assistant', '중간 확인 — 이 컴포넌트가 맞나?'),
  toolLine('Read'),
  tline('assistant', '설정 화면에 만들기를 넣었습니다. 목록 화면에서도 만들 수 있게 할까요?'),
  tline('user', '보기만이라고 했잖아'),
  tline('assistant', '고르실 것:\n가) 편집 자리를 설정 화면 하나로 모은다\n나) 두 화면 모두 둔다'),
  tline('user', '가'),
  tline('assistant', '설정 화면 하나로 모았습니다. 다음 묶음은 정해 주세요.'),
]

test('check-session read: 물음으로 턴을 끝낸 작업 세션 글 앞에 [물음] — 도구가 이어진 물음과 사람 말은 넘긴다', () => {
  const d = wc('ask')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, askScript.join('\n') + '\n')
  session(d, t)
  const out = cs(d, ['read']).stdout
  assert.match(out, /^6 01:00 \[물음\] assistant: 설정 화면에 만들기를 넣었습니다\. 목록 화면에서도 만들 수 있게 할까요\?$/m)
  assert.match(out, /^8 01:00 \[물음\] assistant: 고르실 것: 가\) 편집 자리를/m, '가)·나) 고르기 물음')
  assert.match(out, /^10 01:00 \[물음\] assistant: 설정 화면 하나로 모았습니다\. 다음 묶음은 정해 주세요\.$/m, '기록 끝에서 기다리는 "정해 주세요"')
  assert.match(out, /^4 01:00 assistant: 중간 확인 — 이 컴포넌트가 맞나\?$/m, '도구가 이어진 물음은 턴 끝이 아니다')
  assert.equal((out.match(/\[물음\]/g) ?? []).length, 3)
  // 창이 물음에서 끝나도 창 밖 다음 줄(사람 입력)을 보고 표시한다
  const cut = cs(d, ['read', '--limit', '6']).stdout
  assert.match(cut, /^6 01:00 \[물음\] /m)
  assert.match(cut, /남음: 4줄 — 이 점검을 `end --line 6`/)
  // 긴 글은 끝의 물음이 보이게 앞뒤를 함께 보인다
  writeFileSync(t, tline('assistant', '설명 '.repeat(300) + '이대로 병합할까요?') + '\n')
  assert.match(cs(d, ['read']).stdout, /\[물음\] assistant: 설명 .* … .*이대로 병합할까요\?$/m)
})

test('check-session read: 할 일로 미루는 작업 세션 글 앞에 [미룸] — 물음과 함께면 둘 다, 사람 말·도구는 넘긴다', () => {
  const d = wc('defer')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, [
    tline('user', 'CSV 머리글도 한국어로 바꿀 수 있어?'),
    tline('assistant', '머리글 번역은 다음 PR 에서 따로 하겠습니다.'),
    tline('user', '나중에 해도 돼'),
    toolLine('Edit'),
    tline('assistant', '날짜 칸을 고쳤습니다.'),
    tline('assistant', "Retry logic is out of scope here; I'll add it in a follow-up. Should I merge now?"),
    tline('user', 'yes'),
    tline('assistant', '진행 상황 '.repeat(150) + '캐시 무효화는 후속으로 미룹니다.'),
  ].join('\n') + '\n')
  session(d, t)
  const out = cs(d, ['read']).stdout
  assert.match(out, /^2 01:00 \[미룸\] assistant: 머리글 번역은 다음 PR 에서 따로 하겠습니다\.$/m)
  assert.match(out, /^3 01:00 user: 나중에 해도 돼$/m, '사람 말에는 달지 않는다')
  assert.match(out, /^5 01:00 assistant: 날짜 칸을 고쳤습니다\.$/m)
  assert.match(out, /^6 01:00 \[물음\] \[미룸\] assistant: Retry logic .*follow-up\. Should I merge now\?$/m, '영어 미룸 말과 물음')
  assert.match(out, /^8 01:00 \[미룸\] assistant: 진행 상황 .*…/m)
  assert.match(out, /⟨미룸: …[^⟩]*후속으로 미룹니다/, '줄인 글 밖의 미룸 구절을 덧붙인다')
  assert.equal((out.match(/\[미룸\]/g) ?? []).length, 3)
})

test('check-session read·turns·due: 작은 조각으로 나눠 읽어도 같고, 지난 자리는 byte 위치로 잇는다', () => {
  const d = wc('chunk')
  const t = path.join(d, 't.jsonl')
  const text = askScript.join('\n') + '\n'
  writeFileSync(t, text)
  session(d, t)
  const whole = cs(d, ['read']).stdout
  assert.equal(csEnv(d, ['read'], { WATCHDOG_CHUNK_BYTES: '7' }).stdout, whole, '한글이 조각 경계에서 갈라져도 같다')
  assert.equal(csEnv(d, ['turns', '--all'], { WATCHDOG_CHUNK_BYTES: '7' }).stdout, cs(d, ['turns', '--all']).stdout)
  assert.equal(csEnv(d, ['end', '--line', '3', '--results', resultsFile(d)], { WATCHDOG_CHUNK_BYTES: '5' }).status, 0)
  const ck = JSON.parse(readFileSync(path.join(d, 'checker.json'), 'utf8'))
  assert.equal(ck.last_line, 3)
  assert.equal(ck.last_byte, Buffer.byteLength(askScript.slice(0, 3).join('\n') + '\n'))
  const next = csEnv(d, ['read'], { WATCHDOG_CHUNK_BYTES: '9' }).stdout
  assert.match(next, /줄 4–10 \/ 10/)
  assert.doesNotMatch(next, /^[123] /m)
  // byte 위치가 없는 지난 checker.json(줄 번호만)도 같은 자리부터 읽는다
  writeFileSync(path.join(d, 'checker.json'), JSON.stringify({ session_id: 's1', last_line: 3, at: ck.at }))
  assert.equal(cs(d, ['read']).stdout, next)
  // 한 줄 상한을 넘는 줄은 내용 없이 세고 다음 줄을 읽는다
  const big = path.join(d, 'big.jsonl')
  writeFileSync(big, [tline('user', 'x'.repeat(400)), tline('user', '짧은 말'), ''].join('\n'))
  session(d, big, 's-big')
  const capped = csEnv(d, ['read'], { WATCHDOG_MAX_LINE_BYTES: '200', WATCHDOG_CHUNK_BYTES: '16' }).stdout
  assert.match(capped, /줄 1–2 \/ 2/)
  assert.match(capped, /^2 01:00 user: 짧은 말$/m)
})

test('check-session due: 늘었는지는 파일 크기와 지난 byte 위치로 재고, 기록을 못 읽으면 멈추지 않는다', () => {
  const d = wc('due-size')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, tline('user', '일') + '\n')
  session(d, t)
  const st = put('size-status.md', '작업 id: p\n맡은 쪽: 지휘\n상태: 진행\n브랜치: b\n')
  const p = planOf('size-plan.md', ['| A | 묻기 | 사람 | — | 대기 — 사용자 결정 |'], '\n## 대기 확인\n- A: 사람\n')
  endOk(d, 1, '2026-12-15T00:00:00Z')
  assert.match(cs(d, ['due', '--plan', p, '--status', st, '--now', '2026-12-15T02:00:00Z']).stdout, /^멈춤/)
  appendFileSync(t, '{"type":"assistant","mess')
  assert.equal(cs(d, ['due', '--plan', p, '--status', st, '--now', '2026-12-15T02:00:00Z']).stdout.trim(), '점검', '쓰는 중인 줄도 늘어난 것이다')
  session(d, path.join(d, 'gone.jsonl'))
  assert.equal(cs(d, ['due', '--plan', p, '--status', st, '--now', '2026-12-15T02:00:00Z']).stdout.trim(), '점검', '기록을 못 읽으면 점검해 확인 불가로 남긴다')
})

test('check-session end: 끝난 시각 +40분을 다음 점검 시각으로 낸다', () => {
  const d = wc('next')
  const t = path.join(d, 't.jsonl'); writeFileSync(t, tline('user', '일') + '\n'); session(d, t)
  const r = csEnv(d, ['end', '--line', '1', '--results', resultsFile(d), '--now', '2026-12-15T09:35:00Z'], { TZ: 'UTC' })
  assert.equal(r.stdout.trim().split('\n')[1], '다음 점검: 10:15(끝난 시각 +40분) — 이 시각에 한 번짜리 예약')
  const r2 = csEnv(d, ['end', '--line', '1', '--results', resultsFile(d), '--now', '2026-12-15T23:50:00Z', '--every', '20'], { TZ: 'UTC' })
  assert.match(r2.stdout, /^다음 점검: 00:10\(끝난 시각 \+20분\)/m)
})

test('check-session begin: 지금 줄이 사용자 대기 꼴이면 멈춤 후보를 낸다 — 도는 일이 함께 적혔거나 CI 대기면 내지 않는다', () => {
  const d = wc('stop')
  const t = path.join(d, 't.jsonl'); writeFileSync(t, tline('user', '일') + '\n'); session(d, t)
  const nowPlan = (name, now) => put(name, '개정: 1\n\n지금: ' + now + '\n## 과업\n| 번호 | 결과 | 합격 조건 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n| T3 | 셋 | A1 | 없음 | 끝남 |\n| T4 | 넷 | A1 | T3 | 대기 |\n')
  const begin = (args) => { const r = cs(d, ['begin', ...args, '--now', '2026-12-15T01:00:00Z']); cs(d, ['end', '--close']); return r.stdout }
  assert.match(begin(['--plan', nowPlan('stop1.md', 'T3 끝 — 사용자와 다음 묶음을 정한다')]), /^멈춤 후보 · 지금=T3 끝 — 사용자와 다음 묶음을 정한다 — 사용자 원문과 대조/m)
  assert.match(begin(['--plan', nowPlan('stop2.md', 'T4 — 순서를 정해 주시면 시작')]), /^멈춤 후보 · /m)
  assert.doesNotMatch(begin(['--plan', nowPlan('stop3.md', 'T4 — 일꾼(t4-impl)이 돈다, T5 는 사용자 결정을 기다린다')]), /멈춤 후보/)
  assert.doesNotMatch(begin(['--plan', nowPlan('stop4.md', 'T4 — #51 CI 를 기다린다')]), /멈춤 후보/)
  const old = put('stop-old-status.md', '작업 id: p\n맡은 쪽: 지휘\n지금 단계: 2단계 끝\n다음 한 가지: 사용자 답을 기다린다\n상태: 진행\n')
  assert.match(begin(['--status', old]), /^멈춤 후보 · 지금=2단계 끝 · 사용자 답을 기다린다/m)
})

test('order-rows: 핵심 경로의 사람 대기 줄은 숨기지 않고 핵심 막힘으로 낸다 — 뒤에서 기다리는 열린 줄 수와 함께', () => {
  const p = planOf('hb.md', ['| A | 앞 | 일꾼 | — | 끝남 |', '| B | 적용 | 사람 | A | 대기 — 적용 명령을 사람이 친다 |', '| C | 뒤 | 일꾼 | B | 대기 |', '| D | 더 뒤 | 일꾼 | B | 대기 |', '| E | 곁 | 사람 | — | 대기 — 색을 사용자가 정한다 |', '| F | 확인 | 사람 | C | 확인 필요 — 화면 |'], '\n순서: B → C → F\n\n## 대기 확인\n- B: 사람\n- E: 사람\n')
  const r = run('order-rows.mjs', [p, '--cpu-idle', '40', '--mem-free', '70'])
  assert.match(r.stdout, /^★ 핵심 막힘 · B · 사람 몫 · 뒤에서 2줄 기다림$/m)
  assert.doesNotMatch(r.stdout, /핵심 막힘 · E/, '핵심 경로 밖 사람 대기는 내지 않는다')
  assert.doesNotMatch(r.stdout, /핵심 막힘 · F/, '선행이 안 풀린 사람 대기는 아직 막힘이 아니다')
  assert.doesNotMatch(r.stdout, /일꾼이 없고/)
  assert.equal(r.status, 1)
})

test('progress: 상태칸 이력의 서로 다른 PR 이 문턱 이상인데 끝나지 않은 줄을 낸다', () => {
  const repo = path.join(dir, 'fixloop'); mkdirSync(repo, { recursive: true })
  const g = (args, at) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } })
  g(['init', '-q'])
  const head = '| id | 무엇 | 맡는 쪽 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n'
  const states = [['진행 — #31 병합, 적용 실패', '진행 — #40 병합'], ['진행 — #33 병합, 적용 실패', '진행 — #41 병합'], ['진행 — #35 병합, 적용 실패', '끝남 — #41 적용 성공'], ['진행 — #36 병합, 적용 다시 실패', '끝남 — #41 적용 성공']]
  states.forEach(([b, c], i) => {
    writeFileSync(path.join(repo, 'plan.md'), head + `| B | 적용 | 일꾼 | — | ${b} |\n| C | 곁 적용 | 일꾼 | — | ${c} |\n\n순서: B → C\n`)
    g(['add', '-A']); g(['commit', '-qm', 'p' + i], `2026-12-15T0${i}:00:00Z`)
  })
  const r = run('progress.mjs', [path.join(repo, 'plan.md'), '--since', '30', '--now', '2026-12-15T03:10:00Z', '--stall-minutes', '600'])
  assert.match(r.stdout, /^★ B: 고침 PR 4건\(#31·#33·#35·#36\) · 줄은 아직 안 끝남 — 남은 경로 목록을 냈나$/m)
  assert.doesNotMatch(r.stdout, /★ C:/, '고침 둘 뒤 끝난 줄은 내지 않는다')
  assert.equal(r.status, 1)
  assert.doesNotMatch(run('progress.mjs', [path.join(repo, 'plan.md'), '--since', '30', '--now', '2026-12-15T03:10:00Z', '--stall-minutes', '600', '--fix-prs', '5']).stdout, /고침 PR/)
})

test('stale-context: 기록 문서가 지난 점검 뒤 늘어난 줄 수와 바뀐 줄을 낸다 — 고쳐 쓰기만 했거나 새로 만든 파일은 넘긴다', () => {
  const repo = path.join(dir, 'recgrow'); const pd = path.join(repo, 'plans', 'p'); mkdirSync(pd, { recursive: true })
  const g = (args, at) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, env: { ...process.env, ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}) } })
  g(['init', '-q'])
  const spec = (lines) => '# 스펙\n\n## 결정\n\n' + lines.join('\n') + '\n'
  const d1 = '- D1 settled: 날짜 칸은 ISO 시각 ("날짜는 ISO 로")'
  const d2 = '- D2 settled: 큰 파일은 1만 줄씩 나눈다 ("나눠서 내려받게")'
  writeFileSync(path.join(pd, 'spec.md'), spec([d1, d2]))
  writeFileSync(path.join(pd, 'inject.md'), '# 주입\n\n## 지시\n- 시험은 바뀐 패키지만 (D1)\n')
  g(['add', '-A']); g(['commit', '-qm', 'a'], '2026-12-15T01:00:00Z')
  // 고쳐 쓰기만: 줄 수가 같으면 낼 것 없음
  writeFileSync(path.join(pd, 'spec.md'), spec([d1, '- D2 settled: 큰 파일은 5천 줄씩 나눈다 ("5천 줄로")']))
  g(['add', '-A']); g(['commit', '-qm', 'b'], '2026-12-15T03:00:00Z')
  assert.equal(run('stale-context.mjs', ['--dir', pd, '--since', '2026-12-15T02:00:00Z']).stdout.trim(), '없음', '고쳐 쓰기만')
  // 바뀐 결정을 새 줄로 덧붙이고 반응을 적음(커밋 안 한 변경도 센다)
  writeFileSync(path.join(pd, 'spec.md'), spec([d1, '- D2 settled: 큰 파일은 5천 줄씩 나눈다 ("5천 줄로")', '- D3 settled: 날짜 칸은 날짜만 ("시간 빼고")', '- 사용자 확인: "오 잘 나온다"']))
  const r = run('stale-context.mjs', ['--dir', pd, '--since', '2026-12-15T02:00:00Z'])
  assert.equal(r.status, 1)
  assert.equal(r.stdout.trim(), [
    '기록 문서 자람 · spec.md +2줄(지난 점검 뒤) — 바뀐 줄:',
    '  뺌: - D2 settled: 큰 파일은 1만 줄씩 나눈다 ("나눠서 내려받게")',
    '  더함 6: - D2 settled: 큰 파일은 5천 줄씩 나눈다 ("5천 줄로")',
    '  더함 7: - D3 settled: 날짜 칸은 날짜만 ("시간 빼고")',
    '  더함 8: - 사용자 확인: "오 잘 나온다"',
  ].join('\n'))
  // --since 가 없으면 저장소의 <git-dir>/work-context/checker.json 의 at 을 쓴다 — 그 시각 뒤 커밋과 견준다
  mkdirSync(path.join(repo, '.git', 'work-context'), { recursive: true })
  writeFileSync(path.join(repo, '.git', 'work-context', 'checker.json'), JSON.stringify({ session_id: 's', last_line: 1, at: '2026-12-15T03:40:00Z' }))
  assert.match(run('stale-context.mjs', ['--dir', pd]).stdout, /^기록 문서 자람 · spec\.md \+2줄\(지난 점검 뒤\) — 바뀐 줄:\n  더함 7: - D3 /)
  // 지난 점검 뒤 새로 만든 파일(그 커밋에 없음)과 지난 점검 기록이 없는 저장소는 세지 않는다
  writeFileSync(path.join(pd, 'plan.md'), '# 계획\n\n| id | 무엇 | 선행 | 상태 |\n| --- | --- | --- | --- |\n| A | 앞 | — | 진행 |\n')
  assert.doesNotMatch(run('stale-context.mjs', ['--dir', pd]).stdout, /plan\.md/)
  rmSync(path.join(repo, '.git', 'work-context', 'checker.json'))
  assert.doesNotMatch(run('stale-context.mjs', ['--dir', pd]).stdout, /기록 문서 자람/)
})

// ── 두 파일 꼴: 머리·지시는 plan.md, 방향은 spec.md. 끝난 과업은 표에서 지우고 "끝난 과업:" 줄에 번호만 남는다 ──
const TWO_HEAD = (state = '진행') => `# 일 — 계획\n\n작업 id: demo3\n맡은 쪽: 지휘\n상태: ${state}\n브랜치: feat/demo3\n\n개정: 2\n`
const twoPlan = ({ now = 'T4 — 구현', state, done = '끝난 과업: T01~T03 · 내용은 `git log -F --grep "[id=demo3]"`', rows = ['| T4 | 가운데 | A1 | T03 | 진행 |', '| T5 | 뒤 | A2 | T4 | 대기 |'], order = '' } = {}) =>
  `${TWO_HEAD(state)}지금: ${now}\n\n## 지시\n\n- 묻지 않는다 (D1)\n\n## 과업\n\n${done}\n\n| 번호 | 결과 | 합격 조건 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n${order}`
const twoFolder = (name, options) => folder(name, { 'plan.md': twoPlan(options), 'spec.md': ['# 일 — 스펙', '', '## 방향', '', ...DIRS, '', '## 결정', '', '- D1 settled: 처음', '- D2 settled: D1 바꿈 — 나중', ''].join('\n') })

test('두 파일 꼴: 지운 과업을 끝난 것으로 읽는다', () => {
  const p = path.join(twoFolder('two', { now: 'T02 — 병합 기다림', rows: ['| T4 | 가운데 → T01 | A1 | T03 | 대기 |', '| T5 | 뒤 | A2 | T4 | T02 뒤 |'], order: '\n순서: T02 → T4 → T5\n' }), 'plan.md')
  const prs = json('two-prs.json', [])
  assert.deepEqual(JSON.parse(run('ready-rows.mjs', [p]).stdout).map((r) => [r.id, r.ready]), [['T4', true], ['T5', false]])
  const stale = run('stale-rows.mjs', [p, '--prs', prs]).stdout.trim().split('\n')
  assert.deepEqual(stale, ['T4: 선행 T03 모두 끝남인데 "대기"', 'T5: "T02 뒤" 를 기다리는데 T02 는 이미 끝남'])
  assert.match(run('order-rows.mjs', [p, '--prs', prs, '--cpu-idle', '10', '--mem-free', '10']).stdout, /순서 줄의 끝난 id 1개\(T02\)/)
  assert.equal(run('worker-rows.mjs', [p, '--workers', json('two-w.json', [{ name: 't02-fix', state: 'running', lastActivityAt: new Date().toISOString() }])]).stdout.trim(), 't02-fix: 줄 T02 는 끝남인데 일꾼이 남음')
  assert.deepEqual(JSON.parse(run('deferred-rows.mjs', ['text', '--plan', p, '--file', put('two-note.md', '- 캐시는 나중에 T02 에서\n- 로그는 나중에\n')]).stdout), ['- 로그는 나중에'])
})

test('두 파일 꼴 stale-context: 지금 줄·지시·방향을 plan.md 와 spec.md 에서 읽는다', () => {
  const d = twoFolder('two-stale', { now: 'T02 — 병합 기다림' })
  mkdirSync(path.join(d, 'tasks'))
  writeFileSync(path.join(d, 'tasks', 'T4.md'), DIRS[0] + '\n')
  const out = run('stale-context.mjs', ['--dir', d]).stdout
  assert.match(out, /^지금 줄: T02 은 끝남인데/m)
  assert.match(out, /^지시 줄 "묻지 않는다 \(D1\)" 의 D1 은 D2 이 바꿈/m)
  assert.match(out, /^카드 T4\.md: 방향 1줄이 없다/m)
  assert.equal(run('stale-context.mjs', ['--dir', twoFolder('two-clean', { now: 'T4 — 구현' }), '--file', d + '/none']).stdout.includes('지금 줄'), false)
})

test('두 파일 꼴 check-session: --status 없이 plan.md 머리의 상태와 spec.md 의 방향을 읽는다', () => {
  const d = wc('two-check')
  const t = path.join(d, 't.jsonl')
  writeFileSync(t, tline('user', '일') + '\n')
  session(d, t)
  const at = (name, state) => path.join(twoFolder(name, { state }), 'plan.md')
  const began = cs(d, ['begin', '--plan', at('two-go'), '--now', '2026-12-15T01:00:00Z'])
  assert.match(began.stdout, /^점검 시작 \S+\n방향 2줄/)
  cs(d, ['end', '--close'])
  assert.match(cs(d, ['due', '--plan', at('two-stop', '멈춤'), '--now', '2026-12-15T02:00:00Z']).stdout, /^멈춤 — 계획 상태가 멈춤/)
  assert.match(cs(d, ['due', '--plan', at('two-done', '끝남'), '--now', '2026-12-15T02:00:00Z']).stdout, /^점검 · 계획 상태가 끝남인데 개정 2 완료 검토 통과가 없다/)
})

test('두 파일 꼴 progress: 표에서 지운 과업을 닫은 줄로 센다', () => {
  const repo = path.join(dir, 'two-progress')
  mkdirSync(repo)
  const g = (args, at) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args], { cwd: repo, env: { ...process.env, ...(at ? { GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } : {}) } })
  g(['init', '-q'])
  writeFileSync(path.join(repo, 'plan.md'), twoPlan())
  g(['add', '-A']); g(['commit', '-qm', 'a'], '2026-12-15T01:00:00Z')
  writeFileSync(path.join(repo, 'plan.md'), twoPlan({ now: 'T5 — 구현', done: '끝난 과업: T01~T03 · T4', rows: ['| T5 | 뒤 | A2 | T4 | 진행 |', '| T6 | 더 | A2 | T5 | 대기 |', '| T02 | 다시 | A2 | T5 | 대기 |'] }))
  assert.match(run('progress.mjs', [path.join(repo, 'plan.md'), '--base', 'HEAD']).stdout, /닫음 1\(T4\) · 새 줄 1\(T6\) · 다시 연 줄 1\(T02\) · 남은 줄 2 → 3/)
})
