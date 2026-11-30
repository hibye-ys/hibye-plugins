'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync } = require('node:child_process')
const runtime = require('../scripts/work-context.cjs')

const SCRIPT = path.resolve(__dirname, '../scripts/work-context.cjs')
const CHECKLIST_FILE = path.resolve(__dirname, '../skills/work-context/assets/checklist.md')
const CHECKLIST = fs.readFileSync(CHECKLIST_FILE, 'utf8').trim()
const FIXTURES = path.resolve(__dirname, 'fixtures')
const SLUG = '2026-11-24-120000-fixture'
const PLAN_REL = `docs/plans/${SLUG}`
const CONFIG = { schema_version: 1, plans: { directory: 'docs/plans' }, memory: { directory: 'docs/memory', index: 'MEMORY.md' }, intent: { directory: 'intent' } }

function git(root, ...args) { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }
function fixture(name) { return fs.readFileSync(path.join(FIXTURES, name), 'utf8') }
function sid(tag) { return `wc-${process.pid}-${tag}` }

function writePlan(root, slug, { branch, id = 'FIXTURE-T03', stage = '구현 중', status = '진행' } = {}) {
  const dir = path.join(root, 'docs/plans', slug)
  fs.mkdirSync(dir, { recursive: true })
  let head = fixture('plan/status.md').replace('__BRANCH__', branch)
  if (id !== 'FIXTURE-T03') head = head.replace('작업 id: FIXTURE-T03', `작업 id: ${id}`)
  if (stage !== '구현 중') head = head.replace('지금 단계: 구현 중', `지금 단계: ${stage}`)
  if (status !== '진행') head = head.replace('상태: 진행', `상태: ${status}`)
  fs.writeFileSync(path.join(dir, 'status.md'), head)
  fs.writeFileSync(path.join(dir, 'inject.md'), fixture('plan/inject.md'))
  return dir
}

function makeRepo(t, { branch = 'fixture-branch', config = CONFIG, plan = true, planBranch = branch, slug = SLUG } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-test-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const records = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-records-'))
  t.after(() => fs.rmSync(records, { recursive: true, force: true }))
  const root = path.join(base, 'repo')
  fs.mkdirSync(root)
  git(root, 'init', '-q', '-b', branch)
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  git(root, 'config', 'user.name', 'Fixture')
  if (config) fs.writeFileSync(path.join(root, '.work-context.json'), JSON.stringify(config))
  fs.mkdirSync(path.join(root, 'docs/plans'), { recursive: true })
  if (plan) writePlan(root, slug, { branch: planBranch })
  fs.mkdirSync(path.join(root, 'docs/memory'), { recursive: true })
  fs.writeFileSync(path.join(root, 'docs/memory/MEMORY.md'), fixture('memory/MEMORY.md'))
  fs.writeFileSync(path.join(root, 'docs/memory/detail.md'), fixture('memory/detail.md'))
  fs.writeFileSync(path.join(root, 'docs/memory/other.md'), fixture('memory/other.md'))
  fs.mkdirSync(path.join(root, 'intent'), { recursive: true })
  fs.writeFileSync(path.join(root, 'intent/work.md'), fixture('intent/work.md'))
  return { base, root, records, env: { ...process.env, CLAUDE_PLUGIN_DATA: records } }
}

function hook(repo, mode, input, extraEnv = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, mode], { input: JSON.stringify(input), encoding: 'utf8', env: { ...repo.env, ...extraEnv } })
  assert.equal(result.status, 0, `mode ${mode} exited ${result.status}: ${result.stderr}`)
  return result
}

function output(result) {
  assert.ok(result.stdout.length > 0, 'expected hook JSON on stdout')
  return JSON.parse(result.stdout).hookSpecificOutput
}

const SHORT_HOME = ['WORK_CONTEXT short · 목표: 픽스처 목표 첫 줄이다.', CHECKLIST].join('\n')

test('a) session-start startup+compact inject the full text in order', t => {
  const repo = makeRepo(t)
  const session_id = sid('a')
  for (const source of ['startup', 'compact']) {
    const out = output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source }))
    assert.equal(out.hookEventName, 'SessionStart')
    const text = out.additionalContext
    assert.match(text, /WORK_CONTEXT full/)
    assert.ok(text.includes(`계획 폴더: ${PLAN_REL}`), 'plan path in header')
    assert.ok(text.includes(`checkout: ${fs.realpathSync(repo.root)}`), 'checkout in header')
    for (const needle of [
      '픽스처 목표 첫 줄이다.', '픽스처 목표 둘째 줄이다.',
      '작업 id: FIXTURE-T03', '맡은 쪽: claude', '지금 단계: 구현 중', '다음 한 가지: 훅 스크립트를 작성한다',
      `(source: ${PLAN_REL}/status.md)`,
      '픽스처 지시 본문이다.', '픽스처 읽을 곳 본문이다.',
      CHECKLIST,
      'intent/work.md', 'W1', '픽스처 운영 결정', '본문은 해당 작업 전에 그 파일을 열어 읽는다.',
      'docs/memory/MEMORY.md', '- [픽스처 교훈](detail.md)', '- [다른 교훈](other.md)', '해당 줄의 상세 파일은 그 작업 전에 연다.',
    ]) assert.ok(text.includes(needle), `missing: ${needle}`)
    assert.doesNotMatch(text, /PRIVATE_/)
    assert.doesNotMatch(text, /WORK_CONTEXT_WARN/, 'a fixture inside every limit warns nothing')
    const order = ['## 목표', '## 지금', '## 지시', '## 체크리스트', '## 읽을 곳', '## 운영 결정 인덱스', '## 메모리 인덱스']
    const idx = order.map((h) => text.indexOf(h))
    assert.ok(idx.every((i) => i >= 0), 'all sections present')
    assert.deepEqual([...idx].sort((a, b) => a - b), idx, 'sections in order')
  }
})

test('b) turn right after session-start is exactly the short form', t => {
  const repo = makeRepo(t)
  const session_id = sid('b')
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  const out = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }))
  assert.equal(out.hookEventName, 'UserPromptSubmit')
  assert.equal(out.additionalContext, SHORT_HOME)
})

test('c) editing inject.md makes the next turn full, then short again', t => {
  const repo = makeRepo(t)
  const session_id = sid('c')
  const base = { session_id, cwd: repo.root }
  hook(repo, 'session-start', { ...base, hook_event_name: 'SessionStart', source: 'startup' })
  assert.equal(output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext, SHORT_HOME)
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 목표 첫 줄이다.', '> "바뀐 목표 첫 줄이다."'))
  const full = output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }))
  assert.match(full.additionalContext, /WORK_CONTEXT full/)
  assert.ok(full.additionalContext.includes('바뀐 목표 첫 줄이다.'))
  const short = output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }))
  assert.equal(short.additionalContext, ['WORK_CONTEXT short · 목표: "바뀐 목표 첫 줄이다."', CHECKLIST].join('\n'))
})

test('d) head edit triggers full, table-only edit stays short', t => {
  const repo = makeRepo(t)
  const session_id = sid('d')
  const base = { session_id, cwd: repo.root }
  hook(repo, 'session-start', { ...base, hook_event_name: 'SessionStart', source: 'startup' })
  assert.equal(output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext, SHORT_HOME)
  const statusPath = path.join(repo.root, PLAN_REL, 'status.md')
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('지금 단계: 구현 중', '지금 단계: 검증 중'))
  const full = output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }))
  assert.match(full.additionalContext, /WORK_CONTEXT full/)
  assert.ok(full.additionalContext.includes('지금 단계: 검증 중'))
  assert.equal(output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext, SHORT_HOME)
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('| 구현 | 진행 |', '| 구현 | 끝남 |'))
  assert.equal(output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext, SHORT_HOME)
})

test('e) post-edit emits only the columns that changed since this session was last shown', t => {
  const repo = makeRepo(t)
  const session_id = sid('e')
  const base = { session_id, cwd: repo.root, hook_event_name: 'PostToolUse' }
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  const injectAbs = path.join(repo.root, PLAN_REL, 'inject.md')
  const edit = (file_path) => hook(repo, 'post-edit', { ...base, tool_name: 'Edit', tool_input: { file_path } })
  assert.equal(edit(injectAbs).stdout, '', 'unchanged plan file prints nothing')
  fs.writeFileSync(injectAbs, fs.readFileSync(injectAbs, 'utf8').replace('픽스처 지시 본문이다.', '바뀐 지시 본문이다.'))
  const update = output(edit(injectAbs))
  assert.equal(update.hookEventName, 'PostToolUse')
  const text = update.additionalContext
  assert.ok(text.startsWith('WORK_CONTEXT update · 바뀐 칸: 지시\n'), text.split('\n')[0])
  assert.ok(text.includes('## 지시') && text.includes('바뀐 지시 본문이다.'))
  for (const unchanged of ['## 목표', '## 지금', '## 읽을 곳', '## 체크리스트', '## 운영 결정 인덱스', '## 메모리 인덱스']) assert.ok(!text.includes(unchanged), `${unchanged} was not re-injected`)
  assert.equal(edit(path.join(repo.root, 'src/other.js')).stdout, '', 'unrelated file prints nothing')
  assert.equal(edit(injectAbs).stdout, '', 'no further change prints nothing')
  const statusAbs = path.join(repo.root, PLAN_REL, 'status.md')
  fs.writeFileSync(statusAbs, fs.readFileSync(statusAbs, 'utf8').replace('다음 한 가지: 훅 스크립트를 작성한다', '다음 한 가지: 시험을 쓴다'))
  const head = output(edit(statusAbs)).additionalContext
  assert.ok(head.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금\n'))
  assert.ok(head.includes('다음 한 가지: 시험을 쓴다') && !head.includes('## 지시'))
  fs.writeFileSync(injectAbs, fs.readFileSync(injectAbs, 'utf8').replace('픽스처 목표 첫 줄이다.', '새 목표.').replace('바뀐 지시 본문이다.', '또 바뀐 지시.'))
  assert.ok(output(edit(injectAbs)).additionalContext.startsWith('WORK_CONTEXT update · 바뀐 칸: 목표, 지시\n'), 'columns come in full-text order')
})

test('e2) two plan files edited one after the other never inject the same column twice', t => {
  const repo = makeRepo(t)
  const session_id = sid('e2')
  const base = { session_id, cwd: repo.root, hook_event_name: 'PostToolUse' }
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  const injectAbs = path.join(repo.root, PLAN_REL, 'inject.md')
  const statusAbs = path.join(repo.root, PLAN_REL, 'status.md')
  const edit = (file_path) => hook(repo, 'post-edit', { ...base, tool_name: 'Edit', tool_input: { file_path } })
  // each hook runs right after its own edit
  fs.writeFileSync(injectAbs, fs.readFileSync(injectAbs, 'utf8').replace('픽스처 지시 본문이다.', '바뀐 지시 본문이다.'))
  const first = output(edit(injectAbs)).additionalContext
  fs.writeFileSync(statusAbs, fs.readFileSync(statusAbs, 'utf8').replace('다음 한 가지: 훅 스크립트를 작성한다', '다음 한 가지: 시험을 쓴다'))
  const second = output(edit(statusAbs)).additionalContext
  assert.ok(first.startsWith('WORK_CONTEXT update · 바뀐 칸: 지시\n') && !first.includes('## 지금'))
  assert.ok(second.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금\n') && !second.includes('## 지시'))
  // both edits already on disk when the first hook runs: the second hook has nothing left to say
  fs.writeFileSync(injectAbs, fs.readFileSync(injectAbs, 'utf8').replace('바뀐 지시 본문이다.', '다시 바뀐 지시.'))
  fs.writeFileSync(statusAbs, fs.readFileSync(statusAbs, 'utf8').replace('다음 한 가지: 시험을 쓴다', '다음 한 가지: 병합한다'))
  const both = output(edit(injectAbs)).additionalContext
  assert.ok(both.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금, 지시\n'))
  assert.equal(edit(statusAbs).stdout, '', 'the status.md hook finds nothing new')
})

test('e3) a record written by 0.1.x (no per-column prints) gets the full text on the next plan edit', t => {
  const repo = makeRepo(t)
  const session_id = sid('e3')
  const file = runtime.recordPath(session_id, fs.realpathSync(repo.root), repo.env)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify({ version: 1, session_id, root: fs.realpathSync(repo.root), fingerprint: 'old', plan_folder: PLAN_REL, updated_at: '2026-11-29T00:00:00.000Z' }))
  const injectAbs = path.join(repo.root, PLAN_REL, 'inject.md')
  const text = output(hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: injectAbs } })).additionalContext
  assert.match(text, /^WORK_CONTEXT full/)
  assert.ok(text.includes('## 메모리 인덱스'))
})

test('f) missing config prints nothing', t => {
  const repo = makeRepo(t, { config: null, plan: false })
  const session_id = sid('f')
  assert.equal(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }).stdout, '')
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
  assert.equal(hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(repo.root, 'x.md') } }).stdout, '')
})

test('g) branch match wins, 끝남 ignored, pointer overrides', t => {
  const repo = makeRepo(t, { branch: 'g-branch', plan: false })
  const session_id = sid('g')
  const start = () => output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  writePlan(repo.root, '2026-11-24-100000-a', { branch: 'g-branch', id: 'PLAN-A' })
  writePlan(repo.root, '2026-11-24-110000-b', { branch: 'other-branch', id: 'PLAN-B' })
  assert.ok(start().includes('PLAN-A'))
  assert.ok(!start().includes('PLAN-B'))
  const statusA = path.join(repo.root, 'docs/plans/2026-11-24-100000-a/status.md')
  fs.writeFileSync(statusA, fs.readFileSync(statusA, 'utf8').replace('상태: 진행', '상태: 끝남'))
  assert.ok(start().includes('이 브랜치(g-branch)에 맡은 계획 폴더가 없다'))
  const gitDir = git(repo.root, 'rev-parse', '--absolute-git-dir')
  fs.writeFileSync(path.join(gitDir, 'work-context-active'), 'docs/plans/2026-11-24-110000-b\n')
  assert.ok(start().includes('PLAN-B'))
})

test('h) worktree cwd wins over CLAUDE_PROJECT_DIR', t => {
  const repo = makeRepo(t, { branch: 'h-main', plan: false })
  writePlan(repo.root, '2026-11-24-100000-main', { branch: 'h-main', id: 'MAIN-PLAN' })
  git(repo.root, 'add', '.')
  git(repo.root, 'commit', '-qm', 'fixture')
  const linked = path.join(repo.base, 'linked')
  git(repo.root, 'worktree', 'add', '-qb', 'h-work', linked)
  const wtStatus = path.join(linked, 'docs/plans/2026-11-24-100000-main/status.md')
  fs.writeFileSync(wtStatus, fs.readFileSync(wtStatus, 'utf8').replace('작업 id: MAIN-PLAN', '작업 id: WT-PLAN').replace('브랜치: h-main', '브랜치: h-work'))
  const out = output(hook(repo, 'session-start', { session_id: sid('h'), cwd: linked, hook_event_name: 'SessionStart', source: 'startup' }, { CLAUDE_PROJECT_DIR: repo.root }))
  assert.ok(out.additionalContext.includes('WT-PLAN'))
  assert.ok(!out.additionalContext.includes('MAIN-PLAN'))
  assert.ok(out.additionalContext.includes(`checkout: ${fs.realpathSync(linked)}`))
})

test('i) no plan folder keeps checklist, indexes and the missing-plan line', t => {
  const repo = makeRepo(t, { plan: false })
  const out = output(hook(repo, 'session-start', { session_id: sid('i'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }))
  const text = out.additionalContext
  assert.ok(text.includes(CHECKLIST))
  assert.ok(text.includes('intent/work.md'))
  assert.ok(text.includes('- [픽스처 교훈](detail.md)'))
  assert.ok(text.includes('이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다. 일을 시작하면 work-context 스킬대로 계획 폴더를 만든다.'))
  assert.ok(!text.includes('## 목표'))
  assert.ok(!text.includes('## 지금'))
})

function bigMemory(repo, count) {
  const lines = ['# 메모리 인덱스', '']
  for (let i = 0; i < count; i++) lines.push(`- [교훈 ${i} — 설명이 조금 길다](detail-${i}.md)`)
  fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), lines.join('\n'))
}
function startText(repo, tag) {
  return output(hook(repo, 'session-start', { session_id: sid(tag), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
}

test('j) past the soft limit nothing is dropped: both indexes stay and one WARN line sizes every column', t => {
  const repo = makeRepo(t)
  bigMemory(repo, 300)
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(repo.root, `intent/area${i}.md`), `설명: 영역 ${i} — ${'가'.repeat(100)}\n\n## A${i} · 영역\n- 규칙: SECRET_BODY_${i}\n- 갱신: 2026-11-20\n`)
  const text = startText(repo, 'j')
  assert.ok(text.length > runtime.MAX_FULL_CHARS && text.length <= runtime.HARD_FULL_CHARS, `full text is ${text.length} chars`)
  assert.ok(text.includes('교훈 0 —') && text.includes('교훈 299 —'), 'the whole memory index is in')
  assert.ok(text.includes('intent/area0.md') && text.includes('intent/area11.md'), 'the whole intent index is in')
  assert.doesNotMatch(text, /줄였다|잘림/)
  const warn = text.split('\n').filter((line) => line.startsWith('WORK_CONTEXT_WARN: 전체'))
  assert.equal(warn.length, 1)
  assert.match(warn[0], /^WORK_CONTEXT_WARN: 전체 \d+자 — 상한 9000 · 목표 \d+ · 지금 \d+ · 지시 \d+ · 체크리스트 \d+ · 읽을 곳 \d+ · intent \d+ · 메모리 \d+$/)
  assert.doesNotMatch(text, /SECRET_BODY/)
})

test('j2) only past the hard limit is the text cut, and the cut names what was lost', t => {
  const repo = makeRepo(t)
  bigMemory(repo, 900)
  const text = startText(repo, 'j2')
  assert.ok(text.length <= runtime.HARD_FULL_CHARS && text.length > runtime.HARD_FULL_CHARS - 500, `cut text is ${text.length} chars: cut at the limit, not before it`)
  const last = text.split('\n').at(-1)
  assert.equal(last, '잘림: 메모리(일부)')
  assert.ok(text.includes('픽스처 목표 첫 줄이다.') && text.includes('## 운영 결정 인덱스'), 'columns before the cut stay whole')
  assert.match(text.split('\n').find((line) => line.startsWith('WORK_CONTEXT_WARN: 전체')), /메모리 \d+$/, 'the size line survives the cut')
  bigMemory(repo, 20)
  assert.doesNotMatch(startText(repo, 'j3'), /잘림|WORK_CONTEXT_WARN/, 'a small index is neither warned nor cut')
})

test('render prints text only and never touches records', t => {
  const repo = makeRepo(t)
  const full = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'full', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(full.status, 0)
  assert.ok(full.stdout.includes('WORK_CONTEXT full'))
  assert.throws(() => JSON.parse(full.stdout))
  const short = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'short', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(short.status, 0)
  assert.equal(short.stdout.trim(), SHORT_HOME)
  assert.deepEqual(fs.readdirSync(repo.records), [])
})

test('missing files and malformed heads name the file and field', t => {
  const repo = makeRepo(t)
  const statusPath = path.join(repo.root, PLAN_REL, 'status.md')
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').split('\n').filter((line) => !line.startsWith('다음 한 가지:')).join('\n'))
  fs.unlinkSync(path.join(repo.root, PLAN_REL, 'inject.md'))
  const gitDir = git(repo.root, 'rev-parse', '--absolute-git-dir')
  fs.writeFileSync(path.join(gitDir, 'work-context-active'), `${PLAN_REL}\n`)
  const out = output(hook(repo, 'session-start', { session_id: sid('malformed'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }))
  assert.ok(out.additionalContext.includes(`${PLAN_REL}/status.md`))
  assert.ok(out.additionalContext.includes('다음 한 가지'))
  assert.ok(out.additionalContext.includes(`${PLAN_REL}/inject.md 없음`))
})

test('newest status.md wins and the others are listed', t => {
  const repo = makeRepo(t, { plan: false })
  const a = writePlan(repo.root, '2026-11-24-100000-a', { branch: 'fixture-branch', id: 'PLAN-A' })
  const b = writePlan(repo.root, '2026-11-24-110000-b', { branch: 'fixture-branch', id: 'PLAN-B' })
  fs.utimesSync(path.join(a, 'status.md'), new Date('2026-11-20T00:00:00Z'), new Date('2026-11-20T00:00:00Z'))
  fs.utimesSync(path.join(b, 'status.md'), new Date('2026-11-24T00:00:00Z'), new Date('2026-11-24T00:00:00Z'))
  const out = output(hook(repo, 'session-start', { session_id: sid('newest'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }))
  assert.ok(out.additionalContext.includes('PLAN-B'))
  assert.ok(out.additionalContext.includes('같은 브랜치의 다른 계획 폴더: docs/plans/2026-11-24-100000-a'))
})

test('short output lists 바뀜 lines right after the goal', t => {
  const repo = makeRepo(t)
  const session_id = sid('bakkwim')
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(injectPath, ['# 주입 — 픽스처 작업', '', '## 목표', '> "원래 목표"', '> 바뀜: "그건 빼자"', '', '## 지시', '픽스처 지시 본문이다.', '', '## 읽을 곳', '픽스처 읽을 곳 본문이다.', ''].join('\n'))
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  const out = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }))
  assert.equal(out.additionalContext, ['WORK_CONTEXT short · 목표: "원래 목표"', '바뀜: "그건 빼자"', CHECKLIST].join('\n'))
})

test('missing session_id always yields full; invalid config fails visibly', t => {
  const repo = makeRepo(t)
  const full = output(hook(repo, 'turn', { cwd: repo.root, hook_event_name: 'UserPromptSubmit' }))
  assert.match(full.additionalContext, /WORK_CONTEXT full/)
  fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify({ schema_version: 999, plans: { directory: 'docs/plans' } }))
  const failed = output(hook(repo, 'session-start', { session_id: sid('bad'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }))
  assert.match(failed.additionalContext, /WORK_CONTEXT_FAILED/)
})

test('memory index demotes ## headings to ### in place; heading-less index unchanged', t => {
  const plain = makeRepo(t, { plan: false })
  const plainText = output(hook(plain, 'session-start', { session_id: sid('mem-plain'), cwd: plain.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(!plainText.includes('### '), 'no demoted heading without ## lines')
  assert.ok(plainText.includes('- [픽스처 교훈](detail.md)'))
  assert.ok(plainText.includes('- [다른 교훈](other.md)'))

  const repo = makeRepo(t, { plan: false })
  fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), [
    '# 메모리 인덱스',
    '',
    '> 머리말 인용 줄은 싣지 않는다.',
    '',
    '## 매번 적용',
    '',
    '- [항상 교훈](detail.md)',
    '',
    '## 작업별 인덱스',
    '',
    '- [작업 교훈](other.md)',
    '',
  ].join('\n'))
  const text = output(hook(repo, 'session-start', { session_id: sid('mem-head'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  const order = ['## 메모리 인덱스', 'docs/memory/MEMORY.md', '### 매번 적용', '- [항상 교훈](detail.md)', '### 작업별 인덱스', '- [작업 교훈](other.md)', '해당 줄의 상세 파일은 그 작업 전에 연다.']
  const idx = order.map((needle) => text.indexOf(needle))
  assert.ok(idx.every((i) => i >= 0), 'headings and items all present in place')
  assert.deepEqual([...idx].sort((a, b) => a - b), idx, 'headings stay in place, demoted one level')
  assert.ok(!text.includes('\n## 매번 적용'), 'original ## level is gone')
  assert.ok(!text.includes('머리말 인용 줄은 싣지 않는다.'), 'preamble quote lines stay out')
})

test('missing plan lists resume candidates (newest first, max 8, done/legacy skipped) or nothing', t => {
  const ATTACH = '사용자가 가리킨 폴더가 있으면 그 status.md 머리의 맡은 쪽·브랜치 줄을 자기 것으로 고친다(다음 턴부터 주입된다). 브랜치 줄을 고칠 수 없으면 `<git-dir>/work-context-active` 첫 줄에 폴더 경로를 적는다.'
  const repo = makeRepo(t, { branch: 'fresh-branch', plan: false })
  for (let i = 0; i < 9; i++) {
    const slug = `2026-11-${10 + i}-100000-cand-${i}`
    writePlan(repo.root, slug, { branch: `other-${i}`, id: `CAND-${i}` })
    const when = new Date(Date.UTC(2026, 10, 10 + i))
    fs.utimesSync(path.join(repo.root, 'docs/plans', slug, 'status.md'), when, when)
  }
  writePlan(repo.root, '2026-11-24-120000-done', { branch: 'other-done', id: 'CAND-DONE', status: '끝남' })
  const legacy = path.join(repo.root, 'docs/plans/2026-10-01-legacy')
  fs.mkdirSync(legacy, { recursive: true })
  fs.writeFileSync(path.join(legacy, 'status.md'), '# 옛 진행\n\n- 자유 형식이라 머리 여섯 줄이 없다.\n')
  const session_id = sid('resume')
  const text = output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(text.includes('이 브랜치(fresh-branch)에 맡은 계획 폴더가 없다'))
  assert.ok(!text.includes('CAND-0'), 'oldest of nine is cut off at eight')
  for (let i = 1; i <= 8; i++) assert.ok(text.includes(`- CAND-${i} · docs/plans/2026-11-${10 + i}-100000-cand-${i} · claude · other-${i}`), `candidate CAND-${i}`)
  assert.ok(text.indexOf('CAND-8') < text.indexOf('CAND-7'), 'newest first')
  assert.ok(!text.includes('CAND-DONE'), '끝남 skipped')
  assert.ok(!text.includes('2026-10-01-legacy'), 'legacy head skipped')
  assert.ok(text.includes(ATTACH))
  assert.ok(text.indexOf(ATTACH) > text.indexOf('CAND-1'), 'attach line follows the list')
  const short = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.equal(short, CHECKLIST, 'short injection is the checklist alone')

  const empty = makeRepo(t, { plan: false })
  const emptyText = output(hook(empty, 'session-start', { session_id: sid('resume-empty'), cwd: empty.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(!emptyText.includes(ATTACH), 'no candidates, no attach line')
  assert.ok(emptyText.includes('이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다. 일을 시작하면 work-context 스킬대로 계획 폴더를 만든다.\n\n## 체크리스트'), 'no candidates, output unchanged')
})

// --- 0.2.0: checklist file, length warnings, head 점검 line, checkpoints --------

function statusPathOf(repo) { return path.join(repo.root, PLAN_REL, 'status.md') }
function injectPathOf(repo) { return path.join(repo.root, PLAN_REL, 'inject.md') }
function patchFile(file, ...pairs) {
  let text = fs.readFileSync(file, 'utf8')
  for (const [from, to] of pairs) {
    assert.ok(text.includes(from), `fixture lacks: ${from}`)
    text = text.replace(from, to)
  }
  fs.writeFileSync(file, text)
}
function postEdit(repo, session_id, file_path) {
  return hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path } })
}
function shell(repo, session_id, command, tool_name = 'Bash') {
  return hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name, tool_input: { command } })
}
function started(repo, tag) {
  const session_id = sid(tag)
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  return session_id
}

test('checklist: the six questions live in one file and every turn carries that file as written', t => {
  const questions = CHECKLIST.split('\n')
  assert.equal(questions[0], '점검 — 답이 "아니오"면 멈추고 고친다')
  assert.deepEqual(questions.slice(1).map((line) => /^(\d)\. (목표|효율|범위|증거|기억|기록):/.exec(line)?.slice(1, 3).join(' ')), ['1 목표', '2 효율', '3 범위', '4 증거', '5 기억', '6 기록'])
  const repo = makeRepo(t)
  const session_id = started(repo, 'cl')
  const turn = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.ok(turn.endsWith(CHECKLIST), 'short turn ends with the file text')
  const full = output(hook(repo, 'session-start', { session_id: sid('cl2'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'compact' })).additionalContext
  assert.ok(full.includes(`## 체크리스트\n${CHECKLIST}\n\n## 읽을 곳`), 'full text has the file in its checklist column')
})

function copiedPlugin(t, mutate) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-plugin-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.mkdirSync(path.join(dir, 'scripts'))
  fs.mkdirSync(path.join(dir, 'skills/work-context/assets'), { recursive: true })
  fs.copyFileSync(SCRIPT, path.join(dir, 'scripts/work-context.cjs'))
  mutate(path.join(dir, 'skills/work-context/assets/checklist.md'))
  return path.join(dir, 'scripts/work-context.cjs')
}

test('checklist: a missing or empty file shows up in the injected text instead of going blank', t => {
  const repo = makeRepo(t)
  const input = (session_id) => JSON.stringify({ session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })
  const missing = copiedPlugin(t, () => {})
  const gone = spawnSync(process.execPath, [missing, 'turn'], { input: input(sid('cl-missing')), encoding: 'utf8', env: repo.env })
  const goneText = output(gone).additionalContext
  assert.ok(goneText.includes('점검 질문 파일을 읽지 못했다: skills/work-context/assets/checklist.md (ENOENT)'), goneText)
  assert.ok(goneText.includes('## 체크리스트\n점검 질문 파일을 읽지 못했다'), 'the full text puts the notice in the checklist column')
  const empty = copiedPlugin(t, (file) => fs.writeFileSync(file, '\n'))
  const blank = spawnSync(process.execPath, [empty, 'turn'], { input: input(sid('cl-empty')), encoding: 'utf8', env: repo.env })
  assert.ok(output(blank).additionalContext.includes('점검 질문 파일이 비어 있다'))
  const shortAgain = spawnSync(process.execPath, [missing, 'turn'], { input: input(sid('cl-missing')), encoding: 'utf8', env: repo.env })
  assert.ok(output(shortAgain).additionalContext.endsWith('점검 질문 파일을 읽지 못했다: skills/work-context/assets/checklist.md (ENOENT) — 점검 질문 없이 진행하지 말고 스킬 5절을 연다'), 'the short turn shows it too')
})

test('length warnings: directive line, directive column, 지금 단계, 다음 한 가지 each warn once and never block', t => {
  const repo = makeRepo(t)
  const warns = (text) => text.split('\n').filter((line) => line.startsWith('WORK_CONTEXT_WARN:'))
  // directive line: 150 chars is fine, 151 warns
  const line = (n) => `- ${'가'.repeat(n - 2)}`
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.\n순서대로 진행한다.', `${line(150)}\n${line(151)}`])
  assert.deepEqual(warns(startText(repo, 'w1')), ['WORK_CONTEXT_WARN: 지시 2번째 줄 151자 — 상한 150'])
  // directive column: many short lines past 1,500 chars
  patchFile(injectPathOf(repo), [`${line(150)}\n${line(151)}`, Array.from({ length: 12 }, () => line(140)).join('\n')])
  const column = warns(startText(repo, 'w2'))
  assert.equal(column.length, 1)
  assert.match(column[0], /^WORK_CONTEXT_WARN: 지시 칸 1\d{3}자 — 상한 1500$/)
  // head fields
  patchFile(injectPathOf(repo), [Array.from({ length: 12 }, () => line(140)).join('\n'), '픽스처 지시 본문이다.'])
  patchFile(statusPathOf(repo), ['지금 단계: 구현 중', `지금 단계: ${'나'.repeat(151)}`])
  assert.deepEqual(warns(startText(repo, 'w3')), ['WORK_CONTEXT_WARN: 지금 단계 151자 — 상한 150'])
  patchFile(statusPathOf(repo), [`지금 단계: ${'나'.repeat(151)}`, `지금 단계: ${'나'.repeat(150)}`], ['다음 한 가지: 훅 스크립트를 작성한다', `다음 한 가지: ${'다'.repeat(160)}`])
  const next = startText(repo, 'w4')
  assert.deepEqual(warns(next), ['WORK_CONTEXT_WARN: 다음 한 가지 160자 — 상한 150'])
  assert.ok(next.includes('## 지시') && next.includes('## 메모리 인덱스'), 'a warning never removes anything')
})

test('length warnings reach post-edit only for the column that was edited', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'w5')
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.', `- ${'가'.repeat(200)}`])
  const text = output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext
  assert.ok(text.split('\n').includes('WORK_CONTEXT_WARN: 지시 1번째 줄 202자 — 상한 150'))
  patchFile(statusPathOf(repo), ['다음 한 가지: 훅 스크립트를 작성한다', '다음 한 가지: 시험을 쓴다'])
  assert.doesNotMatch(output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext, /WORK_CONTEXT_WARN/, '지금 was edited, the 지시 warning stays out')
})

test('head: six lines and seven lines both parse, a broken head still names the file and field', () => {
  const six = ['# 진행', '', '작업 id: X', '맡은 쪽: claude', '지금 단계: 하나', '다음 한 가지: 둘', '브랜치: b', '상태: 진행', '', '자유 글'].join('\n')
  const parsedSix = runtime.parseStatusHead(six, 'plan/status.md')
  assert.deepEqual(parsedSix.errors, [])
  assert.equal(parsedSix.head['점검'], undefined)
  assert.equal(parsedSix.headLines.length, 6)
  const seven = six.replace('상태: 진행', '상태: 진행\n점검: 1·2번 예, 3번 계획에 없던 일 하나 뺐다')
  const parsedSeven = runtime.parseStatusHead(seven, 'plan/status.md')
  assert.deepEqual(parsedSeven.errors, [])
  assert.equal(parsedSeven.head['점검'], '1·2번 예, 3번 계획에 없던 일 하나 뺐다')
  assert.equal(parsedSeven.headLines.length, 7)
  assert.deepEqual(runtime.parseStatusHead(six.replace('상태: 진행', '상태: 진행\n점검:'), 'plan/status.md').errors, ["plan/status.md: '점검:' 값이 비었다 — 줄을 지우거나 답 한 줄을 적는다"])
  const missingLine = runtime.parseStatusHead(six.replace('다음 한 가지: 둘\n', ''), 'plan/status.md').errors
  assert.ok(missingLine.length > 0 && missingLine[0].startsWith("plan/status.md: 6번째 줄이 '다음 한 가지:'로 시작하지 않는다"), 'a missing head line is still an error')
  assert.deepEqual(runtime.parseStatusHead(six.replace('상태: 진행', '상태: 모름'), 'plan/status.md').errors, ["plan/status.md: '상태:' 값이 '진행|멈춤|끝남'이 아니다"])
})

test('head: the 점검 line shows in the 지금 column of the full text, and rewriting it re-injects nothing', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검: 처음 답\n'])
  const session_id = started(repo, 'ck')
  const full = output(hook(repo, 'session-start', { session_id: sid('ck-full'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(full.includes('다음 한 가지: 훅 스크립트를 작성한다\n점검: 처음 답\n(source:'), 'the line sits in 지금 after the head fields')
  patchFile(statusPathOf(repo), ['점검: 처음 답', '점검: 고쳐 쓴 답'])
  assert.equal(postEdit(repo, session_id, statusPathOf(repo)).stdout, '', 'a 점검-only edit prints nothing')
  const turn = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.equal(turn, SHORT_HOME, 'and the next turn stays short')
})

test('stage change: a new 지금 단계 with the 점검 line untouched reminds; a rewritten 점검 line does not', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검: 처음 답\n'])
  const session_id = started(repo, 'st')
  const REMIND = '단계가 바뀌었다 — 지시 칸에서 끝난 지시를 걷어 내고, 점검 질문에 답해 status.md 머리 점검 줄을 고쳐 쓴다.'
  patchFile(statusPathOf(repo), ['지금 단계: 구현 중', '지금 단계: 검증 중'])
  const reminded = output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext
  assert.ok(reminded.includes(`${REMIND}\n${CHECKLIST}`), 'reminder is followed by the checklist')
  assert.ok(reminded.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금\n'))
  // same edit rewrites both: no reminder
  patchFile(statusPathOf(repo), ['지금 단계: 검증 중', '지금 단계: 마무리 중'], ['점검: 처음 답', '점검: 검증 단계 답'])
  const both = output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext
  assert.ok(both.includes('지금 단계: 마무리 중') && !both.includes(REMIND))
  // 점검 rewritten alone first, then the stage on its own: the earlier rewrite counts, so a stage edit now still reminds
  patchFile(statusPathOf(repo), ['지금 단계: 마무리 중', '지금 단계: 병합 중'])
  assert.ok(output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext.includes(REMIND))
  // the seventh line is optional: a head with six lines reminds too
  const six = makeRepo(t)
  const sixSession = started(six, 'st6')
  patchFile(statusPathOf(six), ['지금 단계: 구현 중', '지금 단계: 검증 중'])
  assert.ok(output(postEdit(six, sixSession, statusPathOf(six))).additionalContext.includes(REMIND))
  // an edit that leaves the stage alone never reminds
  patchFile(statusPathOf(six), ['다음 한 가지: 훅 스크립트를 작성한다', '다음 한 가지: 다음 일'])
  assert.ok(!output(postEdit(six, sixSession, statusPathOf(six))).additionalContext.includes(REMIND))
})

test('stage change: a 점검 line rewritten on its own is remembered, so a later stage-only edit still reminds', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검: 처음 답\n'])
  const session_id = started(repo, 'st2')
  patchFile(statusPathOf(repo), ['점검: 처음 답', '점검: 미리 쓴 답'])
  assert.equal(postEdit(repo, session_id, statusPathOf(repo)).stdout, '')
  patchFile(statusPathOf(repo), ['지금 단계: 구현 중', '지금 단계: 검증 중'])
  const text = output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext
  assert.ok(text.includes('지금 단계: 검증 중') && text.includes('점검: 미리 쓴 답'))
  assert.ok(text.includes('단계가 바뀌었다 — '), 'the stage edit itself left 점검 alone')
})

test('checkpoint commands: only a command word that starts a command is caught', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'cp')
  const reminder = (command) => shell(repo, session_id, command).stdout
  const CATCH = [
    ['git push', 'git push'], ['git push origin main', 'git push'], ['cd /x && git push', 'git push'], ['npm test; git push -f', 'git push'],
    ['true || git push', 'git push'], ['cat a | git push', 'git push'], ['echo hi\ngit push', 'git push'], ['FOO=1 git push', 'git push'],
    ['gh pr create --title "x"', 'gh pr create'], ['gh pr merge 48 --squash', 'gh pr merge'],
    ['orca orchestration worker-start --spec "x"', 'orca orchestration worker-start'],
    ['./plugins/muse-delegate/scripts/muse-run.sh task.md', 'muse-run.sh'], ['/usr/bin/git push', 'git push'],
  ]
  for (const [command, hit] of CATCH) {
    const text = output({ stdout: reminder(command) }).additionalContext
    assert.equal(text, `WORK_CONTEXT checkpoint · ${hit} 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문)\n${CHECKLIST}`, command)
  }
  for (const command of ['git status', 'git pushed', 'git log --oneline', 'echo "git push"', "echo 'gh pr merge'", 'git commit -m "fix; git push"', 'git commit -m "$(cat <<\'EOF\'\ngit push\nEOF\n)"', 'ls muse-run.sh.bak', 'grep git push file', 'gh pr view 3', 'orca orchestration worker-list', '']) {
    assert.equal(reminder(command), '', `must not react to: ${command}`)
  }
  assert.equal(shell(repo, session_id, 'git push', 'Edit').stdout.includes('checkpoint'), true, 'the command, not the tool name, decides')
})

test('checkpoint commands: no plan folder, no config, or no command means silence', t => {
  const noPlan = makeRepo(t, { plan: false })
  assert.equal(shell(noPlan, sid('cp-noplan'), 'git push').stdout, '')
  const noConfig = makeRepo(t, { config: null, plan: false })
  assert.equal(shell(noConfig, sid('cp-noconfig'), 'git push').stdout, '')
  const repo = makeRepo(t)
  assert.equal(hook(repo, 'post-edit', { session_id: sid('cp-none'), cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: {} }).stdout, '')
  fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify({ ...CONFIG, checkpoints: { commands: 'git push' } }))
  assert.equal(shell(repo, sid('cp-bad'), 'git push').stdout, '', 'a shell call stays silent about a broken config')
  assert.match(startText(repo, 'cp-bad-start'), /WORK_CONTEXT_FAILED: checkpoints\.commands must be an array of non-empty strings/, 'session start says so')
})

test('checkpoint commands: .work-context.json checkpoints.commands replaces the default list', t => {
  const repo = makeRepo(t, { config: { ...CONFIG, checkpoints: { commands: ['npm publish', 'deploy.sh'] } } })
  const session_id = sid('cp-config')
  assert.deepEqual(runtime.DEFAULT_CHECKPOINT_COMMANDS, ['git push', 'gh pr create', 'gh pr merge', 'orca orchestration worker-start', 'muse-run.sh'])
  assert.match(output(shell(repo, session_id, 'npm publish --tag next')).additionalContext, /^WORK_CONTEXT checkpoint · npm publish 직후/)
  assert.match(output(shell(repo, session_id, 'cd app && ./bin/deploy.sh prod')).additionalContext, /checkpoint · deploy\.sh 직후/)
  assert.equal(shell(repo, session_id, 'git push').stdout, '', 'the default list no longer applies')
  const none = makeRepo(t, { config: { ...CONFIG, checkpoints: { commands: [] } } })
  assert.equal(shell(none, session_id, 'git push').stdout, '', 'an empty list turns reminders off')
})
