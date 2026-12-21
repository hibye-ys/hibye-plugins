'use strict'
// The files a work session and its check session share: findings delivered once each, session.json kept on the
// work session, the review guard before 끝남, and a check session that stopped.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync, spawn } = require('node:child_process')
const runtime = require('../scripts/work-context.cjs')
const { SCRIPT, MUSE_HOOK, PLAN_REL, PLAN, sid, makeRepo, hook, text, start, turn, tool, stateDir, patchFile } = require('./helpers.cjs')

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
let counter = 0
function addFinding(repo, extra = {}) {
  const dir = stateDir(repo)
  fs.mkdirSync(dir, { recursive: true })
  const item = { id: `f-${++counter}`, at: '2026-12-15T00:00:00Z', kind: 'finding', severity: 'normal', plan_rev: 1, text: `지적 본문 ${counter}`, ...extra }
  fs.appendFileSync(path.join(dir, 'findings.jsonl'), `${JSON.stringify(item)}\n`)
  return item
}
const count = (haystack, needle) => haystack.split(needle).length - 1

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

test('findings: one that does not fit beside another waits for the next hook, and a huge one is cut with a pointer', t => {
  const repo = makeRepo(t)
  start(repo, sid('f4'))
  const items = [addFinding(repo, { text: '가'.repeat(6000) }), addFinding(repo, { text: '나'.repeat(6000) })]
  for (const item of items) {
    const out = text(tool(repo, sid('f4')))
    assert.ok(out.length <= runtime.HARD_FULL_CHARS)
    for (const other of items) assert.equal(out.includes(`[${other.id}]`), other === item)
  }
  const huge = addFinding(repo, { text: '다'.repeat(20000) })
  const cut = text(tool(repo, sid('f4')))
  assert.ok(cut.length <= runtime.HARD_FULL_CHARS && cut.includes(`[${huge.id}]`))
  assert.ok(cut.split('\n').at(-1).startsWith(`잘림: 지적 ${huge.id} — 전문은 `), cut.split('\n').at(-1))
})

const sessionOf = (repo) => JSON.parse(fs.readFileSync(path.join(stateDir(repo), 'session.json'), 'utf8'))
const transcript = (repo, name, minutesAgo = 0) => {
  const file = path.join(repo.base, `${name}.jsonl`)
  const at = new Date(Date.now() - minutesAgo * 60000)
  fs.writeFileSync(file, '{}\n')
  fs.utimesSync(file, at, at)
  return file
}
const begin = (repo, name, { minutesAgo, host = 'claude', ...input } = {}) => start(repo, sid(name), { args: ['--host', host], input: { transcript_path: transcript(repo, name, minutesAgo), ...input } })

test('session.json: it names the work session, its transcript, host and process; a subagent never overwrites it', t => {
  const repo = makeRepo(t)
  begin(repo, 's1')
  const data = sessionOf(repo)
  assert.deepEqual([data.session_id, data.host, data.cwd, path.basename(data.transcript_path)], [sid('s1'), 'claude', repo.root, 's1.jsonl'])
  assert.equal(data.pid, process.pid, 'the process that ran the hook, not the shell in between')
  assert.ok(!Number.isNaN(Date.parse(data.at)))
  begin(repo, 's1', { agent_id: 'sub-1', transcript_path: '/tmp/x/sub.jsonl' })
  assert.deepEqual(sessionOf(repo), data)
})

test('session.json: a worker started or compacted beside a live work session does not take it over', t => {
  const repo = makeRepo(t)
  begin(repo, 'lead')
  for (const source of ['startup', 'compact', 'resume']) {
    begin(repo, 'worker', { source, host: 'codex' })
    assert.equal(sessionOf(repo).session_id, sid('lead'), source)
  }
  turn(repo, sid('worker'))
  assert.equal(sessionOf(repo).session_id, sid('lead'))
})

test('session.json: the next work session takes it when the last one ended, went quiet or was cleared', t => {
  const repo = makeRepo(t)
  const file = path.join(stateDir(repo), 'session.json')
  const kept = (extra) => fs.writeFileSync(file, JSON.stringify({ ...sessionOf(repo), ...extra }))
  const gone = spawnSync(process.execPath, ['-e', '']).pid
  begin(repo, 'a')
  begin(repo, 'b', { source: 'clear' })
  assert.equal(sessionOf(repo).session_id, sid('b'), '/clear in the same process')
  kept({ pid: gone })
  begin(repo, 'c')
  assert.equal(sessionOf(repo).session_id, sid('c'), 'the process ended')
  kept({ transcript_path: transcript(repo, 'c', 45) })
  begin(repo, 'd')
  assert.equal(sessionOf(repo).session_id, sid('d'), 'nothing written for 45 minutes')
  turn(repo, sid('e'))
  assert.equal(sessionOf(repo).session_id, sid('d'), 'a turn takes nothing from a live process')
  kept({ pid: gone })
  turn(repo, sid('e'))
  assert.equal(sessionOf(repo).session_id, sid('e'), 'a turn takes over from an ended one')
})

test('session.json: Muse names its host and passes a camel-case transcript path through', t => {
  const repo = makeRepo(t)
  const env = { ...repo.env, XDG_CACHE_HOME: path.join(repo.base, 'cache') }
  delete env.CLAUDE_PLUGIN_DATA
  const muse = spawnSync(process.execPath, [MUSE_HOOK, 'session-start'], { input: JSON.stringify({ sessionID: sid('s3'), workspacePaths: [repo.root], transcriptPath: '/tmp/x/muse.jsonl', hook_event_name: 'SessionStart' }), encoding: 'utf8', env })
  assert.equal(muse.status, 0)
  const { session_id, transcript_path, host } = sessionOf(repo)
  assert.deepEqual({ session_id, transcript_path, host }, { session_id: sid('s3'), transcript_path: '/tmp/x/muse.jsonl', host: 'muse' })
})

test('check session (WORK_CONTEXT_ROLE=checker): it gets the session-start text, writes no session or delivered file, and is never given findings or turn text', t => {
  const repo = makeRepo(t)
  const checker = { WORK_CONTEXT_ROLE: 'checker' }
  const session_id = sid('k1')
  assert.ok(start(repo, session_id, { env: checker }).includes('지금: T02 — 시험을 쓴다'))
  assert.ok(!fs.existsSync(path.join(stateDir(repo), 'session.json')))
  addFinding(repo)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ now: '지금: T03 — 다음' }))
  assert.equal(turn(repo, session_id, checker), '')
  assert.equal(tool(repo, session_id, 'Read', { file_path: '/x' }, checker), '')
  assert.ok(!fs.existsSync(path.join(stateDir(repo), 'delivered.json')))
  // the work session still gets the finding
  assert.match(text(tool(repo, sid('k3'))), /WORK_CONTEXT 점검 지적 1건/)
})

// --- enforcement: completion review before 끝남, a check session that stopped checking ---------------
// the head is status.md in a folder that has one, plan.md otherwise
const headOf = (repo) => path.join(repo.dir, fs.existsSync(path.join(repo.dir, 'status.md')) ? 'status.md' : 'plan.md')
const closed = (repo) => fs.readFileSync(headOf(repo), 'utf8').replace('상태: 진행', '상태: 끝남')
const toDone = (repo) => ({ file_path: headOf(repo), old_string: '상태: 진행', new_string: '상태: 끝남' })
const preEdit = (repo, tool_name, tool_input, env) => hook(repo, 'pre-edit', { session_id: sid('pe'), cwd: repo.root, hook_event_name: 'PreToolUse', tool_name, tool_input }, env)
const denied = (stdout) => stdout ? JSON.parse(stdout).hookSpecificOutput : null
const attach = (repo, at = new Date().toISOString()) => { const dir = stateDir(repo); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'checker.json'), JSON.stringify({ session_id: 's', last_line: 1, at })) }
const addReview = (repo, rev, verdict) => addFinding(repo, { id: `R-${rev}-${verdict}-${++counter}`, kind: 'review', text: '', review: { verdict, rev, criteria: [] } })

test('pre-edit: turning 상태 into 끝남 is denied until the plan revision has a passing review, only with a check session attached', t => {
  for (const shape of ['two', 'four']) {
    const repo = makeRepo(t, { shape })
    assert.equal(preEdit(repo, 'Edit', toDone(repo)), '', 'no check session: nothing to wait for')
    attach(repo)
    const first = denied(preEdit(repo, 'Edit', toDone(repo)))
    assert.equal(first.permissionDecision, 'deny')
    assert.match(first.permissionDecisionReason, /개정 1 의 완료 검토 통과가 없다/)
    assert.match(first.permissionDecisionReason, /check-session\.mjs reviews --rev/)
    addReview(repo, '1', 'fail')
    assert.match(denied(preEdit(repo, 'Write', { file_path: headOf(repo), content: closed(repo) })).permissionDecisionReason, /마지막 완료 검토 R-1-fail-\d+ 가 불통과/)
    addReview(repo, '0', 'pass')
    assert.equal(denied(preEdit(repo, 'Edit', toDone(repo))).permissionDecision, 'deny', 'a pass for an earlier revision does not close this one')
    addReview(repo, '1', 'pass')
    assert.equal(preEdit(repo, 'Edit', toDone(repo)), '')
    assert.equal(preEdit(repo, 'MultiEdit', { file_path: headOf(repo), edits: [{ old_string: '맡은 쪽: claude', new_string: '맡은 쪽: codex' }] }), '', 'other edits pass')
    assert.equal(preEdit(repo, 'Edit', toDone(repo), { WORK_CONTEXT_ROLE: 'checker' }), '')
  }
})

test('pre-edit: a task row, a plan.md that is no head, a status.md with no plan.md beside it, and an already-closed folder pass', t => {
  const repo = makeRepo(t)
  attach(repo)
  assert.equal(preEdit(repo, 'Edit', { file_path: headOf(repo), old_string: '진행 |', new_string: '끝남 |' }), '')
  const notes = path.join(repo.root, 'notes')
  const four = makeRepo(t, { shape: 'four' })
  attach(four)
  assert.equal(preEdit(four, 'Write', { file_path: path.join(four.dir, 'plan.md'), content: '작업 id: x\n상태: 끝남\n' }), '', 'status.md is the head there')
  fs.mkdirSync(notes)
  assert.equal(preEdit(repo, 'Write', { file_path: path.join(notes, 'plan.md'), content: '상태: 끝남\n' }), '')
  fs.writeFileSync(path.join(notes, 'status.md'), '상태: 진행\n')
  assert.equal(preEdit(repo, 'Edit', { file_path: path.join(notes, 'status.md'), old_string: '상태: 진행', new_string: '상태: 끝남' }), '')
  patchFile(headOf(repo), '상태: 진행', '상태: 끝남')
  assert.equal(preEdit(repo, 'Edit', { file_path: headOf(repo), old_string: '맡은 쪽: claude', new_string: '맡은 쪽: codex' }), '')
})

test('post-edit: a host that cannot deny (apply_patch) is warned after closing without a passing review', t => {
  for (const shape of ['two', 'four']) {
    const repo = makeRepo(t, { shape })
    const session_id = sid('pe2')
    start(repo, session_id)
    attach(repo)
    fs.writeFileSync(headOf(repo), closed(repo))
    const patch = { input: `*** Begin Patch\n*** Update File: ${PLAN_REL}/${path.basename(headOf(repo))}\n@@\n-상태: 진행\n+상태: 끝남\n*** End Patch` }
    assert.match(text(tool(repo, session_id, 'apply_patch', patch)), /WORK_CONTEXT_WARN: 완료 검토 통과 없이 상태를 끝남으로 바꿨다 — 개정 1 의 완료 검토 통과가 없다/)
    addReview(repo, '1', 'pass')
    assert.doesNotMatch(tool(repo, session_id, 'apply_patch', patch), /완료 검토 통과 없이/)
  }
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
