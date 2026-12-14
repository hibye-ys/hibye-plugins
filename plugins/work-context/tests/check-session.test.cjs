'use strict'
// 0.8.0 hook behaviour: new and old plan folders, the 지금 line, check findings injected once each,
// the check-session files, and nothing repeated every turn.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync, spawn } = require('node:child_process')
const runtime = require('../scripts/work-context.cjs')

const SCRIPT = path.resolve(__dirname, '../scripts/work-context.cjs')
const MUSE_HOOK = path.resolve(__dirname, '../hooks/muse-hook.cjs')
const FIXTURES = path.resolve(__dirname, 'fixtures')
const CHECKLIST = fs.readFileSync(path.resolve(__dirname, '../skills/work-context/assets/checklist.md'), 'utf8').trim()
const SLUG = '2026-12-01-120000-new'
const PLAN_REL = `docs/plans/${SLUG}`
const CONFIG = { schema_version: 1, plans: { directory: 'docs/plans' }, memory: { directory: 'docs/memory', index: 'MEMORY.md' }, intent: { directory: 'intent' } }

function git(root, ...args) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
function fixture(name) { return fs.readFileSync(path.join(FIXTURES, name), 'utf8') }
function sid(tag) { return `wc8-${process.pid}-${tag}` }

const NEW_STATUS = (branch) => `# 계획 — 새 꼴\n\n작업 id: NEW-1\n맡은 쪽: claude\n상태: 진행\n브랜치: ${branch}\n`
const TABLE_HEAD = '| 번호 | 결과 | 합격 조건 | 의존 | 상태 |\n| --- | --- | --- | --- | --- |'
const PLAN = ({ now = '지금: T02 — 시험을 쓴다', rows = ['| T01 | 끝난 일 | A1 | 없음 | 끝남 #1 |', '| T02 | 하는 일 | A2 | T01 | 진행 |', '| T03 | 다음 일 | A3 | T02 | 대기 |'] } = {}) =>
  `# 계획\n\n개정: 1 · 상태: ready\n\n${now === null ? '' : `${now}\n`}## 과업\n\n${TABLE_HEAD}\n${rows.join('\n')}\n\n## 공통 검증\n\n없음\n`

function makeRepo(t, { config = CONFIG, shape = 'new', branch = 'fixture-branch' } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-08-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'repo')
  const records = path.join(base, 'records')
  fs.mkdirSync(root)
  git(root, 'init', '-q', '-b', branch)
  if (config) fs.writeFileSync(path.join(root, '.work-context.json'), JSON.stringify(config))
  const dir = path.join(root, PLAN_REL)
  fs.mkdirSync(dir, { recursive: true })
  if (shape === 'new') {
    fs.writeFileSync(path.join(dir, 'status.md'), NEW_STATUS(branch))
    fs.writeFileSync(path.join(dir, 'plan.md'), PLAN())
  } else {
    fs.writeFileSync(path.join(dir, 'status.md'), fixture('plan/status.md').replace('__BRANCH__', branch))
  }
  fs.writeFileSync(path.join(dir, 'inject.md'), fixture('plan/inject.md'))
  fs.mkdirSync(path.join(root, 'docs/memory'), { recursive: true })
  for (const name of ['MEMORY.md', 'detail.md', 'other.md']) fs.writeFileSync(path.join(root, 'docs/memory', name), fixture(`memory/${name}`))
  fs.mkdirSync(path.join(root, 'intent'))
  fs.writeFileSync(path.join(root, 'intent/work.md'), fixture('intent/work.md'))
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: records }
  delete env.WORK_CONTEXT_ROLE
  return { base, root, dir, env }
}

function hook(repo, args, input, extraEnv = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...[].concat(args)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...repo.env, ...extraEnv } })
  assert.equal(result.status, 0, `${args} exited ${result.status}: ${result.stderr}`)
  return result.stdout
}
function hookAsync(repo, mode, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SCRIPT, mode], { env: repo.env })
    let stdout = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout }))
    child.stdin.end(JSON.stringify(input))
  })
}
const text = (stdout) => { assert.ok(stdout.length > 0, 'expected hook JSON on stdout'); return JSON.parse(stdout).hookSpecificOutput.additionalContext }
const start = (repo, session_id, extra = {}) => text(hook(repo, ['session-start', ...(extra.args || [])], { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup', transcript_path: '/tmp/x/transcript.jsonl', ...(extra.input || {}) }, extra.env))
const turn = (repo, session_id, env) => hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }, env)
const tool = (repo, session_id, tool_name = 'Read', tool_input = { file_path: path.join(repo.root, 'README.md') }, env) => hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name, tool_input }, env)
const stateDir = (repo) => path.join(git(repo.root, 'rev-parse', '--absolute-git-dir'), 'work-context')
let counter = 0
function addFinding(repo, extra = {}) {
  const dir = stateDir(repo)
  fs.mkdirSync(dir, { recursive: true })
  const item = { id: `f-${++counter}`, at: '2026-12-15T00:00:00Z', kind: 'finding', severity: 'normal', plan_rev: 1, text: `지적 본문 ${counter}`, ...extra }
  fs.appendFileSync(path.join(dir, 'findings.jsonl'), `${JSON.stringify(item)}\n`)
  return item
}
const count = (haystack, needle) => haystack.split(needle).length - 1

test('new head: four lines in any order parse; a missing one is named; the old six-line head is still the old head', () => {
  const four = '# 진행\n\n작업 id: X\n맡은 쪽: claude\n상태: 진행\n브랜치: b\n'
  const parsed = runtime.parseStatusHead(four, 's.md')
  assert.deepEqual(parsed.errors, [])
  assert.equal(parsed.format, 'new')
  assert.deepEqual(parsed.head, { '작업 id': 'X', '맡은 쪽': 'claude', '상태': '진행', '브랜치': 'b' })
  assert.deepEqual(runtime.parseStatusHead(four.replace('상태: 진행\n브랜치: b', '브랜치: b\n상태: 진행'), 's.md').errors, [])
  assert.deepEqual(runtime.parseStatusHead(four.replace('브랜치: b\n', ''), 's.md').errors, ["s.md: '브랜치:' 줄이 없다"])
  assert.equal(runtime.parseStatusHead(fixture('plan/status.md').replace('__BRANCH__', 'b'), 's.md').format, 'old')
  const plan = runtime.parsePlan(PLAN())
  assert.equal(plan.now, '지금: T02 — 시험을 쓴다')
  assert.deepEqual(plan.rows.filter((row) => row.active).map((row) => row.id), ['T02'])
})

test('new folder: session start carries the 지금 line and the running rows under their header, not the head stage fields', t => {
  const repo = makeRepo(t)
  const full = start(repo, sid('n1'))
  assert.ok(full.includes(`계획 폴더: ${PLAN_REL}`))
  assert.ok(full.includes(`## 지금\n작업 id: NEW-1\n맡은 쪽: claude\n지금: T02 — 시험을 쓴다\n${TABLE_HEAD}\n| T02 | 하는 일 | A2 | T01 | 진행 |\n(source: ${PLAN_REL}/status.md · ${PLAN_REL}/plan.md)`), full)
  assert.ok(!full.includes('T01 | 끝난 일') && !full.includes('T03 | 다음 일'), 'only running rows')
  for (const needle of ['픽스처 목표 첫 줄이다.', '픽스처 지시 본문이다.', '픽스처 읽을 곳 본문이다.', '## 운영 결정 인덱스', '## 메모리 인덱스']) assert.ok(full.includes(needle), needle)
  assert.ok(!full.includes(CHECKLIST) && !full.includes('## 체크리스트'))
  assert.doesNotMatch(full, /WORK_CONTEXT_WARN/)
})

test('old folder with decisions, design files and evidence: the six-line head stage is injected as written and nothing about those files warns', t => {
  const repo = makeRepo(t, { shape: 'old' })
  fs.writeFileSync(path.join(repo.dir, 'decisions.md'), '# 결정\n\n## d1 · 하나\n')
  fs.writeFileSync(path.join(repo.dir, 'design.md'), '# 설계\n\n본문만 있다\n')
  fs.mkdirSync(path.join(repo.dir, 'evidence'))
  fs.writeFileSync(path.join(repo.dir, 'evidence/loose.md'), 'x')
  const full = start(repo, sid('o1'))
  assert.ok(full.includes(`## 지금\n작업 id: FIXTURE-T03\n맡은 쪽: claude\n지금 단계: 구현 중\n다음 한 가지: 훅 스크립트를 작성한다\n(source: ${PLAN_REL}/status.md)`), full)
  assert.doesNotMatch(full, /WORK_CONTEXT_WARN/)
  assert.equal(turn(repo, sid('o1')), '')
})

test('new folder without a 지금 line: the full text and every turn warn until it is written', t => {
  const repo = makeRepo(t)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ now: null }))
  const WARN = `WORK_CONTEXT_WARN: ${PLAN_REL}/plan.md 에 '지금:' 줄이 없다 — '## 과업' 바로 위에 '지금: <과업 id> — <다음 행동 또는 기다리는 조건>' 한 줄을 둔다`
  const session_id = sid('n2')
  assert.ok(start(repo, session_id).split('\n').includes(WARN))
  assert.equal(text(turn(repo, session_id)), WARN)
  assert.equal(text(turn(repo, session_id)), WARN)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN())
  const fixed = text(tool(repo, session_id, 'Edit', { file_path: path.join(repo.dir, 'plan.md') }))
  assert.match(fixed, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  assert.equal(turn(repo, session_id), '')
})

test('new folder: a moved 지금 line reminds once right after the plan.md edit; a row-only edit re-injects 지금 without the reminder', t => {
  const repo = makeRepo(t)
  const session_id = sid('n3')
  start(repo, session_id)
  const REMIND = '지금 줄이 바뀌었다 — 지시 칸에 끝난 지시가 남았으면 걷어 낸다.'
  const planPath = path.join(repo.dir, 'plan.md')
  fs.writeFileSync(planPath, PLAN({ now: '지금: T03 — 사용자 확인을 기다린다' }))
  const moved = text(tool(repo, session_id, 'Edit', { file_path: planPath }))
  assert.ok(moved.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금\n') && moved.includes('지금: T03 — 사용자 확인을 기다린다') && moved.endsWith(REMIND))
  assert.equal(tool(repo, session_id, 'Edit', { file_path: planPath }), '', 'the same edit hooked again says nothing')
  for (let i = 0; i < 3; i++) assert.equal(turn(repo, session_id), '', 'no turn repeats it')
  fs.writeFileSync(planPath, PLAN({ now: '지금: T03 — 사용자 확인을 기다린다', rows: ['| T02 | 하는 일 | A2 | T01 | 끝남 #2 |', '| T03 | 다음 일 | A3 | T02 | 진행 |'] }))
  const rows = text(tool(repo, session_id, 'Edit', { file_path: planPath }))
  assert.ok(rows.includes('| T03 | 다음 일 | A3 | T02 | 진행 |') && !rows.includes(REMIND))
})

test('checkpoint reminder: a new folder asks about the plan 지금 line; an old folder keeps its words', t => {
  const repo = makeRepo(t)
  assert.equal(text(tool(repo, sid('c1'), 'Bash', { command: 'git push origin x' })), `WORK_CONTEXT checkpoint · git push 직후 — 점검 질문에 한 줄로 답했는가(PR 본문). plan.md 의 지금 줄이 지금과 맞는가\n${CHECKLIST}`)
  const old = makeRepo(t, { shape: 'old' })
  assert.equal(text(tool(old, sid('c2'), 'Bash', { command: 'git push origin x' })), `WORK_CONTEXT checkpoint · git push 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문). status.md 머리의 지금 단계·다음 한 가지가 지금과 맞는가\n${CHECKLIST}`)
})

test('ceiling: with a huge 읽을 곳, intent index and many running rows the text fits, and the goal, the directives and the 지금 line stay whole', t => {
  const repo = makeRepo(t)
  const injectPath = path.join(repo.dir, 'inject.md')
  const directives = Array.from({ length: 8 }, (_, i) => `- 지시 ${i} ${'나'.repeat(100)}`).join('\n')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 지시 본문이다.', directives).replace('픽스처 읽을 곳 본문이다.', Array.from({ length: 120 }, (_, i) => `- 읽을 곳 ${i} ${'다'.repeat(60)}`).join('\n')))
  for (let i = 0; i < 30; i++) fs.writeFileSync(path.join(repo.root, `intent/area${i}.md`), `설명: 영역 ${i}\n\n## A${i} · 영역 ${i} ${'라'.repeat(80)}\n- 규칙: x\n- 갱신: 2026-11-20\n`)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ rows: Array.from({ length: 40 }, (_, i) => `| T${i} | ${'마'.repeat(200)} | A1 | 없음 | 진행 |`) }))
  for (const args of [[], ['--split-memory']]) {
    const full = start(repo, sid(`ceil${args.length}`), { args })
    assert.ok(full.length <= runtime.HARD_FULL_CHARS, `${full.length} chars`)
    for (const needle of ['픽스처 목표 첫 줄이다.\n픽스처 목표 둘째 줄이다.', directives, '지금: T02 — 시험을 쓴다']) assert.ok(full.includes(needle), needle.slice(0, 40))
    assert.ok(full.includes('진행 줄 40개 — 한도에 맞춰 줄였다'), 'the running rows fold into a count before anything essential is cut')
  }
})

test('findings: each goes in once, at whichever of a turn or a tool call comes first; a tool call with nothing new says nothing', t => {
  const repo = makeRepo(t)
  const session_id = sid('f1')
  start(repo, session_id)
  assert.equal(tool(repo, session_id), '', 'no findings file: silence')
  const first = addFinding(repo, { severity: 'urgent' })
  const viaTurn = text(turn(repo, session_id))
  assert.ok(viaTurn.startsWith('WORK_CONTEXT 점검 지적 1건'), viaTurn)
  assert.ok(viaTurn.includes(`- [${first.id}] 지적 · 급함 · 계획 개정 1: ${first.text}`))
  assert.equal(tool(repo, session_id), '', 'already delivered at the turn')
  assert.equal(turn(repo, session_id), '')
  const second = addFinding(repo, { kind: 'review', text: '완료 검토', review: { verdict: 'fail', rev: 3, criteria: [{ id: 'A2', result: 'fail', evidence: '시험 하나 실패' }] } })
  fs.appendFileSync(path.join(stateDir(repo), 'findings.jsonl'), 'not json\n{"text":"no id"}\n')
  const viaTool = text(tool(repo, session_id, 'Grep', { pattern: 'x' }))
  assert.ok(viaTool.includes(`- [${second.id}] 검토 · 계획 개정 1: 완료 검토\n  판정: fail · 개정 3\n  - A2: fail — 시험 하나 실패`), viaTool)
  assert.ok(!viaTool.includes(first.id), 'the first is never repeated')
  assert.equal(turn(repo, session_id), '')
  assert.equal(tool(repo, session_id), '')
  const delivered = JSON.parse(fs.readFileSync(path.join(stateDir(repo), 'delivered.json'), 'utf8'))
  assert.deepEqual(delivered.ids, [first.id, second.id])
})

test('findings: a tool call with nothing new never runs git; a session in another checkout or without opt-in gets none', t => {
  const repo = makeRepo(t)
  const session_id = sid('f2')
  start(repo, session_id)
  addFinding(repo)
  turn(repo, session_id)
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  const spyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-spy-'))
  t.after(() => fs.rmSync(spyDir, { recursive: true, force: true }))
  const log = path.join(spyDir, 'calls.log')
  fs.writeFileSync(path.join(spyDir, 'git'), `#!/bin/sh\necho "$@" >> '${log}'\nexec '${real}' "$@"\n`, { mode: 0o755 })
  const spied = { PATH: `${spyDir}:${process.env.PATH}` }
  for (let i = 0; i < 3; i++) assert.equal(tool(repo, session_id, 'Read', { file_path: '/x' }, spied), '')
  assert.ok(!fs.existsSync(log), 'two stats and no git')
  const off = makeRepo(t, { config: null })
  addFinding(off)
  assert.equal(tool(off, sid('f2b')), '', 'no .work-context.json: nothing injected')
  assert.ok(!fs.existsSync(path.join(stateDir(off), 'delivered.json')))
})

test('findings: hooks running at the same time deliver each finding exactly once', async t => {
  const repo = makeRepo(t)
  const session_id = sid('f3')
  start(repo, session_id)
  const items = [addFinding(repo), addFinding(repo), addFinding(repo)]
  const input = (event, extra) => ({ session_id, cwd: repo.root, hook_event_name: event, ...extra })
  const runs = await Promise.all([
    hookAsync(repo, 'turn', input('UserPromptSubmit')),
    hookAsync(repo, 'post-edit', input('PostToolUse', { tool_name: 'Read', tool_input: { file_path: '/a' } })),
    hookAsync(repo, 'post-edit', input('PostToolUse', { tool_name: 'Grep', tool_input: { pattern: 'b' } })),
    hookAsync(repo, 'turn', input('UserPromptSubmit')),
  ])
  for (const run of runs) assert.equal(run.status, 0)
  // a hook that lost the race says nothing now; the findings it skipped are not lost
  let all = runs.map((run) => run.stdout).join('')
  all += tool(repo, session_id)
  for (const item of items) assert.equal(count(all, `[${item.id}]`), 1, item.id)
})

test('findings: one that does not fit beside a full text waits for the next hook, and a huge one is cut with a pointer', t => {
  const repo = makeRepo(t)
  const injectPath = path.join(repo.dir, 'inject.md')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 읽을 곳 본문이다.', Array.from({ length: 120 }, (_, i) => `- 읽을 곳 ${i} ${'다'.repeat(60)}`).join('\n')))
  const big = addFinding(repo, { text: '가'.repeat(3000) })
  // a session never shown this folder gets the whole text on its turn, near the ceiling
  const first = text(turn(repo, sid('f4')))
  assert.ok(first.startsWith('WORK_CONTEXT full') && first.length <= runtime.HARD_FULL_CHARS, `${first.length}`)
  assert.ok(!first.includes(`[${big.id}]`), 'no room: it waits')
  const next = text(tool(repo, sid('f4')))
  assert.ok(next.includes(`[${big.id}]`))
  const huge = addFinding(repo, { text: '나'.repeat(20000) })
  const cut = text(tool(repo, sid('f4')))
  assert.ok(cut.length <= runtime.HARD_FULL_CHARS && cut.includes(`[${huge.id}]`))
  assert.ok(cut.split('\n').at(-1).startsWith(`잘림: 지적 ${huge.id} — 전문은 `), cut.split('\n').at(-1))
})

test('session.json: session start writes the session, its transcript and host; a subagent never overwrites it', t => {
  const repo = makeRepo(t)
  start(repo, sid('s1'), { args: ['--host', 'claude'] })
  const file = path.join(stateDir(repo), 'session.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(data.session_id, sid('s1'))
  assert.equal(data.transcript_path, '/tmp/x/transcript.jsonl')
  assert.equal(data.host, 'claude')
  assert.equal(data.cwd, repo.root)
  assert.ok(!Number.isNaN(Date.parse(data.at)))
  start(repo, sid('s1'), { args: ['--host', 'claude'], input: { agent_id: 'sub-1', transcript_path: '/tmp/x/sub.jsonl' } })
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).transcript_path, '/tmp/x/transcript.jsonl')
  start(repo, sid('s2'), { args: ['--host', 'codex'] })
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).host, 'codex')
  // Muse: the adapter names its host and passes a camel-case transcript path through
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-muse-cache-'))
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }))
  const env = { ...repo.env, XDG_CACHE_HOME: cache }
  delete env.CLAUDE_PLUGIN_DATA
  const muse = spawnSync(process.execPath, [MUSE_HOOK, 'session-start'], { input: JSON.stringify({ sessionID: sid('s3'), workspacePaths: [repo.root], transcriptPath: '/tmp/x/muse.jsonl', hook_event_name: 'SessionStart' }), encoding: 'utf8', env })
  assert.equal(muse.status, 0)
  assert.deepEqual((({ session_id, transcript_path, host }) => ({ session_id, transcript_path, host }))(JSON.parse(fs.readFileSync(file, 'utf8'))), { session_id: sid('s3'), transcript_path: '/tmp/x/muse.jsonl', host: 'muse' })
})

test('check session (WORK_CONTEXT_ROLE=checker): it gets the session-start text, writes no session or delivered file, and is never given findings or turn text', t => {
  const repo = makeRepo(t)
  const checker = { WORK_CONTEXT_ROLE: 'checker' }
  const session_id = sid('k1')
  assert.ok(start(repo, session_id, { env: checker }).includes('지금: T02 — 시험을 쓴다'))
  assert.ok(!fs.existsSync(path.join(stateDir(repo), 'session.json')))
  addFinding(repo)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ now: null }))
  assert.equal(turn(repo, session_id, checker), '', 'not even a warning')
  assert.equal(hook(repo, 'turn-memory', { session_id: sid('k2'), cwd: repo.root, hook_event_name: 'UserPromptSubmit' }, checker), '')
  assert.equal(tool(repo, session_id, 'Read', { file_path: '/x' }, checker), '')
  assert.ok(!fs.existsSync(path.join(stateDir(repo), 'delivered.json')))
  // the work session still gets the finding
  assert.match(text(tool(repo, sid('k3'))), /WORK_CONTEXT 점검 지적 1건/)
})

// --- enforcement: completion review before 끝남, a check session that stopped checking ---------------
const statusOf = (repo) => path.join(repo.dir, 'status.md')
const toDone = (repo) => ({ file_path: statusOf(repo), old_string: '상태: 진행', new_string: '상태: 끝남' })
const preEdit = (repo, tool_name, tool_input, env) => hook(repo, 'pre-edit', { session_id: sid('pe'), cwd: repo.root, hook_event_name: 'PreToolUse', tool_name, tool_input }, env)
const denied = (stdout) => stdout ? JSON.parse(stdout).hookSpecificOutput : null
const attach = (repo, at = new Date().toISOString()) => { const dir = stateDir(repo); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'checker.json'), JSON.stringify({ session_id: 's', last_line: 1, at })) }
const addReview = (repo, rev, verdict) => addFinding(repo, { id: `R-${rev}-${verdict}-${++counter}`, kind: 'review', text: '', review: { verdict, rev, criteria: [] } })

test('pre-edit: turning 상태 into 끝남 is denied until the plan revision has a passing review, only with a check session attached', t => {
  const repo = makeRepo(t)
  assert.equal(preEdit(repo, 'Edit', toDone(repo)), '', 'no check session: nothing to wait for')
  attach(repo)
  const first = denied(preEdit(repo, 'Edit', toDone(repo)))
  assert.equal(first.permissionDecision, 'deny')
  assert.match(first.permissionDecisionReason, /개정 1 의 완료 검토 통과가 없다/)
  assert.match(first.permissionDecisionReason, /check-session\.mjs reviews --rev/)
  addReview(repo, '1', 'fail')
  assert.match(denied(preEdit(repo, 'Write', { file_path: statusOf(repo), content: NEW_STATUS('fixture-branch').replace('상태: 진행', '상태: 끝남') })).permissionDecisionReason, /마지막 완료 검토 R-1-fail-\d+ 가 불통과/)
  addReview(repo, '0', 'pass')
  assert.equal(denied(preEdit(repo, 'Edit', toDone(repo))).permissionDecision, 'deny', 'a pass for an earlier revision does not close this one')
  addReview(repo, '1', 'pass')
  assert.equal(preEdit(repo, 'Edit', toDone(repo)), '')
  assert.equal(preEdit(repo, 'MultiEdit', { file_path: statusOf(repo), edits: [{ old_string: '맡은 쪽: claude', new_string: '맡은 쪽: codex' }] }), '', 'other edits pass')
  assert.equal(preEdit(repo, 'Edit', toDone(repo), { WORK_CONTEXT_ROLE: 'checker' }), '')
})

test('pre-edit: other files, a status.md with no plan.md beside it, and an already-closed status pass', t => {
  const repo = makeRepo(t)
  attach(repo)
  assert.equal(preEdit(repo, 'Edit', { file_path: path.join(repo.dir, 'plan.md'), old_string: '진행 |', new_string: '끝남 |' }), '')
  const loose = path.join(repo.root, 'notes', 'status.md')
  fs.mkdirSync(path.dirname(loose), { recursive: true })
  fs.writeFileSync(loose, '상태: 진행\n')
  assert.equal(preEdit(repo, 'Edit', { file_path: loose, old_string: '상태: 진행', new_string: '상태: 끝남' }), '')
  fs.writeFileSync(statusOf(repo), NEW_STATUS('fixture-branch').replace('상태: 진행', '상태: 끝남'))
  assert.equal(preEdit(repo, 'Edit', { file_path: statusOf(repo), old_string: '맡은 쪽: claude', new_string: '맡은 쪽: codex' }), '')
})

test('post-edit: a host that cannot deny (apply_patch) is warned after closing without a passing review', t => {
  const repo = makeRepo(t)
  const session_id = sid('pe2')
  start(repo, session_id)
  attach(repo)
  fs.writeFileSync(statusOf(repo), NEW_STATUS('fixture-branch').replace('상태: 진행', '상태: 끝남'))
  const patch = { input: `*** Begin Patch\n*** Update File: ${PLAN_REL}/status.md\n@@\n-상태: 진행\n+상태: 끝남\n*** End Patch` }
  assert.match(text(tool(repo, session_id, 'apply_patch', patch)), /WORK_CONTEXT_WARN: 완료 검토 통과 없이 상태를 끝남으로 바꿨다 — 개정 1 의 완료 검토 통과가 없다/)
  addReview(repo, '1', 'pass')
  assert.doesNotMatch(tool(repo, session_id, 'apply_patch', patch), /완료 검토 통과 없이/)
})

test('stale check session: a turn and a tool call warn once an hour while the last finished check is over an hour old and none runs', t => {
  const repo = makeRepo(t)
  const session_id = sid('st')
  start(repo, session_id)
  assert.equal(turn(repo, session_id), '', 'no check session attached')
  attach(repo, new Date(Date.now() - 20 * 60000).toISOString())
  assert.equal(turn(repo, session_id), '', 'checked 20 minutes ago')
  attach(repo, new Date(Date.now() - 95 * 60000).toISOString())
  fs.writeFileSync(path.join(stateDir(repo), 'checker.lock'), JSON.stringify({ at: new Date().toISOString(), pid: 1 }))
  assert.equal(turn(repo, session_id), '', 'a check is running now')
  fs.rmSync(path.join(stateDir(repo), 'checker.lock'))
  assert.match(text(turn(repo, session_id)), /^WORK_CONTEXT_WARN: 점검 세션이 9[45]분째 점검을 끝내지 않았다/)
  assert.equal(turn(repo, session_id), '', 'said once')
  assert.equal(tool(repo, session_id), '', 'not again after a tool call')
  fs.rmSync(path.join(stateDir(repo), 'checker-warned.json'))
  assert.match(text(tool(repo, session_id)), /점검 세션이 9[45]분째/)
  assert.equal(turn(repo, session_id, { WORK_CONTEXT_ROLE: 'checker' }), '')
})
