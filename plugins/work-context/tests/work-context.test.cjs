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
      'intent/\n- work: W1 픽스처 결정\n본문은 해당 작업 전에 그 파일을 열어 읽는다.',
      'docs/memory/MEMORY.md', '- [픽스처 교훈](detail.md)', '- [다른 교훈](other.md)', '해당 줄의 상세 파일은 그 작업 전에 연다.',
    ]) assert.ok(text.includes(needle), `missing: ${needle}`)
    assert.doesNotMatch(text, /PRIVATE_/)
    assert.doesNotMatch(text, /WORK_CONTEXT_WARN/, 'a fixture inside every limit warns nothing')
    assert.ok(!text.includes(CHECKLIST) && !text.includes('## 체크리스트'), 'no checklist column at session start')
    const order = ['## 목표', '## 지금', '## 지시', '## 읽을 곳', '## 운영 결정 인덱스', '## 메모리 인덱스']
    const idx = order.map((h) => text.indexOf(h))
    assert.ok(idx.every((i) => i >= 0), 'all sections present')
    assert.deepEqual([...idx].sort((a, b) => a - b), idx, 'sections in order')
  }
})

test('b) turns after session-start carry no goal and no checklist: nothing new, nothing said', t => {
  const repo = makeRepo(t)
  const session_id = sid('b')
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  for (let i = 0; i < 3; i++) assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '', `turn ${i + 1}`)
})

test('c) inject.md edited outside a hooked edit: the next turn carries that column once, then nothing', t => {
  const repo = makeRepo(t)
  const session_id = sid('c')
  const base = { session_id, cwd: repo.root }
  hook(repo, 'session-start', { ...base, hook_event_name: 'SessionStart', source: 'startup' })
  assert.equal(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }).stdout, '')
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 목표 첫 줄이다.', '> "바뀐 목표 첫 줄이다."'))
  const update = output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.match(update, /^WORK_CONTEXT update · 바뀐 칸: 목표\n/)
  assert.ok(update.includes('바뀐 목표 첫 줄이다.') && !update.includes('## 지시'))
  assert.equal(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('d) a head edit reaches the next turn as the 지금 column once; text below the head says nothing on a turn', t => {
  const repo = makeRepo(t)
  const session_id = sid('d')
  const base = { session_id, cwd: repo.root }
  hook(repo, 'session-start', { ...base, hook_event_name: 'SessionStart', source: 'startup' })
  const statusPath = path.join(repo.root, PLAN_REL, 'status.md')
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('지금 단계: 구현 중', '지금 단계: 검증 중'))
  const update = output(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.match(update, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  assert.ok(update.includes('지금 단계: 검증 중'))
  assert.equal(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }).stdout, '')
  fs.appendFileSync(statusPath, '\n머리 밑에 덧붙인 줄이다.\n')
  assert.equal(hook(repo, 'turn', { ...base, hook_event_name: 'UserPromptSubmit' }).stdout, '')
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
  assert.ok(fs.readdirSync(repo.records).length > 0 && fs.readdirSync(repo.records).every((name) => name.endsWith('.json')), `no half-written record is left behind: ${fs.readdirSync(repo.records)}`)
  assert.equal(update.hookEventName, 'PostToolUse')
  const text = update.additionalContext
  assert.ok(text.startsWith('WORK_CONTEXT update · 바뀐 칸: 지시\n'), text.split('\n')[0])
  assert.ok(text.includes('## 지시') && text.includes('바뀐 지시 본문이다.'))
  for (const unchanged of ['## 목표', '## 지금', '## 읽을 곳', '## 운영 결정 인덱스', '## 메모리 인덱스']) assert.ok(!text.includes(unchanged), `${unchanged} was not re-injected`)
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

test('i) no plan folder keeps the indexes and the missing-plan line, and turns say nothing', t => {
  const repo = makeRepo(t, { plan: false })
  const out = output(hook(repo, 'session-start', { session_id: sid('i'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' }))
  const text = out.additionalContext
  assert.ok(!text.includes(CHECKLIST))
  assert.equal(hook(repo, 'turn', { session_id: sid('i'), cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
  assert.ok(text.includes('intent/\n- work: W1 픽스처 결정'))
  assert.ok(text.includes('- [픽스처 교훈](detail.md)'))
  assert.ok(text.includes('이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다. 일을 시작하면 work-context 스킬대로 계획 폴더를 만든다.'))
  assert.ok(!text.includes('## 목표'))
  assert.ok(!text.includes('## 지금'))
})

const pad = (i) => String(i).padStart(3, '0')
function memoryFile(repo, lines) { fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), lines.join('\n')) }
function flatMemory(repo, count) { memoryFile(repo, ['# 메모리 인덱스', '', ...Array.from({ length: count }, (_, i) => `- [교훈 ${pad(i)} — 설명이 조금 길다](detail-${pad(i)}.md)`)]) }
function sectionedMemory(repo, always, topical) {
  memoryFile(repo, ['# 메모리 인덱스', '', '## 매번 적용', '', ...Array.from({ length: always }, (_, i) => `- [항상 ${pad(i)} — 매번 읽는다](always-${pad(i)}.md)`), '', '## 작업별 인덱스', '', ...Array.from({ length: topical }, (_, i) => `- [작업 ${pad(i)} — 설명이 조금 길다](topic-${pad(i)}.md)`)])
}
const MEMORY_POINTER_WARN = 'WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 가리킴 한 줄로 줄였다 — 매번 읽을 줄도 빠졌다. 일을 시작하거나 맡기기 전에 docs/memory/MEMORY.md 를 연다'
function startText(repo, tag, extra = {}) {
  return output(hook(repo, 'session-start', { session_id: sid(tag), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup', ...extra })).additionalContext
}
// how many 39-char memory lines make a full text of about `target` chars on this fixture
function memoryLinesFor(repo, target) {
  flatMemory(repo, 0)
  const base = startText(repo, `base-${target}`).length
  return Math.floor((target - base) / 38)
}

test('j) between the soft limit and the host ceiling nothing is dropped: one WARN line sizes every column', t => {
  const repo = makeRepo(t)
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(repo.root, `intent/area${i}.md`), `설명: 영역 ${i} — ${'가'.repeat(30)}\n\n## A${i} · 영역 ${i}\n- 규칙: SECRET_BODY_${i}\n- 갱신: 2026-11-20\n`)
  const count = memoryLinesFor(repo, 9400)
  flatMemory(repo, count)
  const text = startText(repo, 'j')
  assert.ok(text.length > runtime.MAX_FULL_CHARS && text.length <= runtime.HARD_FULL_CHARS, `full text is ${text.length} chars`)
  assert.ok(text.includes('교훈 000 —') && text.includes(`교훈 ${pad(count - 1)} —`), 'the whole memory index is in')
  assert.ok(text.includes('- area0: A0 영역 0') && text.includes('- area11: A11 영역 11'), 'every intent file keeps its line')
  assert.doesNotMatch(text, /줄였다|잘림/)
  const warn = text.split('\n').filter((line) => line.startsWith('WORK_CONTEXT_WARN: 전체'))
  assert.equal(warn.length, 1)
  assert.match(warn[0], /^WORK_CONTEXT_WARN: 전체 \d+자 — 상한 9000 · 목표 \d+ · 지금 \d+ · 지시 \d+ · 읽을 곳 \d+ · intent \d+ · 메모리 \d+$/)
  const intentSize = Number(/intent (\d+)/.exec(warn[0])[1])
  assert.equal(intentSize, text.slice(text.indexOf('## 운영 결정 인덱스'), text.indexOf('## 메모리 인덱스')).trimEnd().length, 'the intent column is counted in the budget')
  assert.doesNotMatch(text, /SECRET_BODY/)
})

test('j2) past the host ceiling the memory index narrows to its first section, and only then is the text cut', t => {
  const repo = makeRepo(t)
  sectionedMemory(repo, 5, 400)
  const narrowed = startText(repo, 'j2')
  assert.ok(narrowed.length <= runtime.HARD_FULL_CHARS, `narrowed text is ${narrowed.length} chars`)
  assert.ok(narrowed.includes('### 매번 적용') && narrowed.includes('- [항상 004 — 매번 읽는다](always-004.md)'), 'the first section stays whole')
  assert.ok(!narrowed.includes('### 작업별 인덱스') && !narrowed.includes('작업 000'))
  assert.ok(narrowed.includes('나머지 절은 한도에 맞춰 줄였다 — docs/memory/MEMORY.md 를 직접 연다'))
  assert.ok(narrowed.split('\n').includes('WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절로 줄였다'))
  assert.doesNotMatch(narrowed, /잘림/)
  // a first section that is itself too big: the pointer line, still visible
  sectionedMemory(repo, 400, 5)
  const pointer = startText(repo, 'j2b')
  assert.ok(pointer.length <= runtime.HARD_FULL_CHARS)
  assert.ok(pointer.includes('메모리 인덱스는 한도에 맞춰 줄였다 — docs/memory/MEMORY.md 를 직접 연다'))
  assert.ok(pointer.split('\n').includes(MEMORY_POINTER_WARN))
})

test('j3) a text still too big after narrowing is cut at the ceiling and the cut names what was lost', t => {
  const repo = makeRepo(t)
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.', Array.from({ length: 160 }, (_, i) => `- 규칙 ${i} ${'나'.repeat(60)}`).join('\n')])
  flatMemory(repo, 50)
  const text = startText(repo, 'j3')
  assert.ok(text.length <= runtime.HARD_FULL_CHARS && text.length > runtime.HARD_FULL_CHARS - 500, `cut text is ${text.length} chars: cut at the ceiling, not before it`)
  assert.ok(text.split('\n').at(-1).startsWith('잘림: 지시(일부), 읽을 곳, intent, 메모리'), text.split('\n').at(-1))
  assert.ok(text.includes('픽스처 목표 첫 줄이다.'))
  assert.match(text.split('\n').find((line) => line.startsWith('WORK_CONTEXT_WARN: 전체')), /메모리 \d+$/, 'the size line survives the cut')
  flatMemory(repo, 20)
  patchFile(injectPathOf(repo), [Array.from({ length: 160 }, (_, i) => `- 규칙 ${i} ${'나'.repeat(60)}`).join('\n'), '픽스처 지시 본문이다.'])
  assert.doesNotMatch(startText(repo, 'j4'), /잘림|WORK_CONTEXT_WARN: 전체/, 'a small text is neither warned nor cut')
})

test('render prints text only and never touches records', t => {
  const repo = makeRepo(t)
  const full = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'full', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(full.status, 0)
  assert.ok(full.stdout.includes('WORK_CONTEXT full'))
  assert.throws(() => JSON.parse(full.stdout))
  const short = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'short', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(short.status, 0)
  assert.equal(short.stdout.trim(), '', 'short is what a turn repeats: no warnings here')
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

test('바뀜 lines stay in the 목표 column of the full text, and a turn repeats none of it', t => {
  const repo = makeRepo(t)
  const session_id = sid('bakkwim')
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(injectPath, ['# 주입 — 픽스처 작업', '', '## 목표', '> "원래 목표"', '> 바뀜: "그건 빼자"', '', '## 지시', '픽스처 지시 본문이다.', '', '## 읽을 곳', '픽스처 읽을 곳 본문이다.', ''].join('\n'))
  const full = output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(full.includes('## 목표\n> "원래 목표"\n> 바뀜: "그건 빼자"\n\n## 지금'))
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('a turn without a session id repeats nothing; invalid config fails visibly', t => {
  const repo = makeRepo(t)
  for (let i = 0; i < 2; i++) assert.equal(hook(repo, 'turn', { cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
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
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '', 'a turn without a plan folder says nothing')

  const empty = makeRepo(t, { plan: false })
  const emptyText = output(hook(empty, 'session-start', { session_id: sid('resume-empty'), cwd: empty.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(!emptyText.includes(ATTACH), 'no candidates, no attach line')
  assert.ok(emptyText.includes('이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다. 일을 시작하면 work-context 스킬대로 계획 폴더를 만든다.\n\n## 운영 결정 인덱스'), 'no candidates, output unchanged')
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

test('checklist: the six questions live in one file; only the reminder after a checkpoint command carries it', t => {
  const questions = CHECKLIST.split('\n')
  assert.equal(questions[0], '점검 — 답이 "아니오"면 멈추고 고친다')
  assert.deepEqual(questions.slice(1).map((line) => /^(\d)\. (목표|효율|범위|증거|기억|기록):/.exec(line)?.slice(1, 3).join(' ')), ['1 목표', '2 효율', '3 범위', '4 증거', '5 기억', '6 기록'])
  const repo = makeRepo(t)
  const session_id = started(repo, 'cl')
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '', 'a turn never carries it')
  const full = output(hook(repo, 'session-start', { session_id: sid('cl2'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'compact' })).additionalContext
  assert.ok(!full.includes(CHECKLIST), 'nor does the session-start text')
  assert.ok(output(shell(repo, session_id, 'git push')).additionalContext.endsWith(CHECKLIST), 'the checkpoint reminder does')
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

test('checklist: a missing or empty file shows up in the checkpoint reminder instead of going blank', t => {
  const repo = makeRepo(t)
  const input = (session_id) => JSON.stringify({ session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'git push' } })
  const missing = copiedPlugin(t, () => {})
  const gone = spawnSync(process.execPath, [missing, 'post-edit'], { input: input(sid('cl-missing')), encoding: 'utf8', env: repo.env })
  assert.ok(output(gone).additionalContext.endsWith('점검 질문 파일을 읽지 못했다: skills/work-context/assets/checklist.md (ENOENT) — 점검 질문 없이 진행하지 말고 스킬 5절을 연다'), gone.stdout)
  const empty = copiedPlugin(t, (file) => fs.writeFileSync(file, '\n'))
  const blank = spawnSync(process.execPath, [empty, 'post-edit'], { input: input(sid('cl-empty')), encoding: 'utf8', env: repo.env })
  assert.ok(output(blank).additionalContext.includes('점검 질문 파일이 비어 있다'))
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
  const emptyCheck = runtime.parseStatusHead(six.replace('상태: 진행', '상태: 진행\n점검:'), 'plan/status.md')
  assert.deepEqual(emptyCheck.errors, [], 'an empty optional line is not a head error')
  assert.deepEqual(emptyCheck.warnings, ["plan/status.md: '점검:' 줄이 비었다 — 줄을 지우거나 답 한 줄을 적는다"])
  assert.equal(emptyCheck.headLines.length, 6)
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
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '', 'and the next turn says nothing')
})

const OLD_REMIND = '지금 단계가 바뀌었다 — 지시 칸에 끝난 지시가 남았으면 걷어 낸다.'
test('stage change: each new 지금 단계 reminds once, right after the edit, with no checklist', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검: 처음 답\n'])
  const session_id = started(repo, 'st')
  const REMIND = OLD_REMIND
  patchFile(statusPathOf(repo), ['지금 단계: 구현 중', '지금 단계: 검증 중'])
  const reminded = output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext
  assert.ok(reminded.endsWith(`\n\n${REMIND}`) && !reminded.includes(CHECKLIST), reminded)
  assert.ok(reminded.startsWith('WORK_CONTEXT update · 바뀐 칸: 지금\n'))
  // rewriting 점검 in the same edit no longer matters: the stage moved
  patchFile(statusPathOf(repo), ['지금 단계: 검증 중', '지금 단계: 마무리 중'], ['점검: 처음 답', '점검: 검증 단계 답'])
  const both = output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext
  assert.ok(both.includes('지금 단계: 마무리 중') && both.includes(REMIND))
  patchFile(statusPathOf(repo), ['지금 단계: 마무리 중', '지금 단계: 병합 중'])
  assert.ok(output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext.includes(REMIND))
  assert.equal(postEdit(repo, session_id, statusPathOf(repo)).stdout, '', 'the same edit hooked again says nothing')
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

const REMINDER = (hit) => `WORK_CONTEXT checkpoint · ${hit} 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문). status.md 머리의 지금 단계·다음 한 가지가 지금과 맞는가\n${CHECKLIST}`
const SSH = 'GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=90"'

test('checkpoint commands: the forms this machine really pushes with are caught', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'cp')
  const CATCH = [
    // plain and piped
    ['git push', 'git push'], ['git push origin main', 'git push'], ['git push -u origin claude/x 2>&1 | tail -3', 'git push'], ['git push -q origin x >/dev/null 2>&1', 'git push'],
    ['git push https://github.com/o/r.git HEAD:claude/x', 'git push'], ['cat a | git push', 'git push'], ['cd /x && git push', 'git push'], ['npm test; git push -f', 'git push'], ['true || git push', 'git push'], ['echo hi\ngit push', 'git push'],
    // env prefix with a quoted value, subshell, braces, timeout, time, nohup sh -c
    [`${SSH} git push -u origin claude/x`, 'git push'], ['(PATH=$S/bin:$PATH git push -u origin x 2>&1)', 'git push'],
    ['(timeout 3000 git push -u origin x > /tmp/push.log 2>&1)', 'git push'], [`{ (${SSH} git push origin x) ; }`, 'git push'], ['time git push -u origin x 2>&1', 'git push'],
    [`nohup sh -c "GIT_SSH_COMMAND='ssh -o ServerAliveInterval=15' git push origin x" > /tmp/p.log 2>&1 &`, 'git push'],
    // control flow
    ['if ok; then git push; fi', 'git push'], ['for b in a b; do git push origin $b; done', 'git push'], ['while true; do git push; done', 'git push'],
    // substitution and line continuation
    ['echo "$(git push)"', 'git push'], ['echo $(git push origin x)', 'git push'], ['x=`git push`', 'git push'], ['git \\\n  push origin x', 'git push'],
    // wrappers and global options
    ['git -C /Users/me/repo push -u origin x', 'git push'], ['git -c http.extraheader=x push', 'git push'], ['git --no-pager push', 'git push'], ['sudo git push', 'git push'], ['sudo -u deploy git push', 'git push'], ['env FOO=1 git push', 'git push'], ['/usr/bin/git push', 'git push'],
    // gh
    ['gh pr create --repo o/app --draft --base main --head claude/x', 'gh pr create'], ['gh pr create -R hibye-ys/hibye-plugins --base main', 'gh pr create'], ['gh -R o/r pr merge 3', 'gh pr merge'], ['gh pr merge $1 --merge --match-head-commit $2 2>&1', 'gh pr merge'], ['gh pr --repo o/r merge 3', 'gh pr merge'],
    // orca
    ['orca orchestration worker-start --spec "x" --json', 'orca orchestration worker-start'],
  ]
  for (const [command, hit] of CATCH) assert.equal(output(shell(repo, session_id, command)).additionalContext, REMINDER(hit), command)
})

test('checkpoint commands: text that only mentions a checkpoint is left alone', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'cp2')
  const QUIET = [
    'git status', 'git pushed', 'git log --oneline', 'git stash push -q -- packages/ui/input.tsx', 'git -C /x stash push -m wip', 'git commit -m "fix; git push"', "git commit -m 'fix; git push'", 'git log --grep="git push"',
    'echo "git push"', "echo 'gh pr merge 3'", 'rg "git push" docs', 'ps -eo pid,command | rg "gate-run|git push" | rg -v "rg "', 'grep git push file', '# git push', 'echo hi # git push', 'ls # done; git push',
    "cat > a.sh <<'EOF'\ngit push origin main\nEOF", 'git commit -m "$(cat <<\'EOF\'\nfix\n\ngit push\nEOF\n)"', 'cat <<-EOF\n\tgh pr merge 3\n\tEOF',
    'gh pr view 3', 'gh -R o/r pr list', 'orca orchestration worker-list', 'orca orchestration send --from x --body "git push"', 'bash -c "echo git push"', 'sudo ls', 'env FOO=1 ls', '',
  ]
  for (const command of QUIET) assert.equal(shell(repo, session_id, command).stdout, '', `must not react to: ${command}`)
  // and a real checkpoint right after a heredoc is still caught
  assert.equal(output(shell(repo, session_id, "cat > a.sh <<'EOF'\ngit push origin main\nEOF\ngit push origin x")).additionalContext, REMINDER('git push'))
})

function gitSpy(t) {
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-spy-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const log = path.join(dir, 'calls.log')
  fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\necho "$@" >> '${log}'\nexec '${real}' "$@"\n`, { mode: 0o755 })
  return { dir, calls: () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n') : []) }
}

test('checkpoint commands: a shell call that is no checkpoint never asks git', t => {
  const repo = makeRepo(t)
  const spy = gitSpy(t)
  const env = { PATH: `${spy.dir}:${process.env.PATH}` }
  const run = (command) => hook(repo, 'post-edit', { session_id: sid('cost'), cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command } }, env)
  for (const command of ['ls -la', 'git status', 'echo "git push"', 'rg foo src | head']) assert.equal(run(command).stdout, '')
  assert.deepEqual(spy.calls(), [], 'git was not run for ordinary commands')
  assert.match(output(run('git push origin x')).additionalContext, /^WORK_CONTEXT checkpoint · git push/)
  assert.ok(spy.calls().length > 0, 'git is asked once the command may be a checkpoint')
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
  assert.deepEqual(runtime.DEFAULT_CHECKPOINT_COMMANDS, ['git push', 'gh pr create', 'gh pr merge', 'orca orchestration worker-start'])
  assert.match(output(shell(repo, session_id, 'npm publish --tag next')).additionalContext, /^WORK_CONTEXT checkpoint · npm publish 직후/)
  assert.match(output(shell(repo, session_id, 'cd app && ./bin/deploy.sh prod')).additionalContext, /checkpoint · deploy\.sh 직후/)
  assert.equal(shell(repo, session_id, 'git push').stdout, '', 'the default list no longer applies')
  const spy = gitSpy(t)
  const spied = (command) => hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command } }, { PATH: `${spy.dir}:${process.env.PATH}` })
  assert.equal(spied('ls').stdout, '')
  assert.deepEqual(spy.calls(), [], 'a command outside the configured list never asks git')
  assert.match(output(spied('npm publish')).additionalContext, /checkpoint · npm publish/)
  const none = makeRepo(t, { config: { ...CONFIG, checkpoints: { commands: [] } } })
  assert.equal(shell(none, session_id, 'git push').stdout, '', 'an empty list turns reminders off')
})

// --- review fixes: a broken head never hides a plan folder; plan switches; subagents; records --

test('head: an empty 점검 line keeps the plan folder and is reported as that one line', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검:\n'])
  const text = startText(repo, 'empty-check')
  assert.ok(text.includes(`계획 폴더: ${PLAN_REL}`), 'the plan folder is still the active one')
  assert.ok(!text.includes('맡은 계획 폴더가 없다'))
  assert.ok(text.includes('다음 한 가지: 훅 스크립트를 작성한다'))
  assert.ok(text.split('\n').includes(`WORK_CONTEXT_WARN: ${PLAN_REL}/status.md: '점검:' 줄이 비었다 — 줄을 지우거나 답 한 줄을 적는다`))
})

test('head: a head that does not parse is listed by name, never silently treated as no plan', t => {
  const repo = makeRepo(t, { plan: false })
  const slug = '2026-11-25-100000-typo'
  writePlan(repo.root, slug, { branch: 'fixture-branch', status: '모름' })
  const text = startText(repo, 'broken')
  assert.ok(text.includes('이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다'))
  assert.ok(text.includes(`머리를 읽을 수 없는 계획 폴더 — 새로 만들기 전에 그 status.md 머리를 고친다:\n- docs/plans/${slug} — docs/plans/${slug}/status.md: '상태:' 값이 '진행|멈춤|끝남'이 아니다`))
  // a free-form old status.md without a head is not a broken head
  const legacy = path.join(repo.root, 'docs/plans/2026-10-01-legacy')
  fs.mkdirSync(legacy, { recursive: true })
  fs.writeFileSync(path.join(legacy, 'status.md'), '# 옛 진행\n\n- 자유 형식\n')
  assert.ok(!startText(repo, 'broken2').includes('2026-10-01-legacy'))
})

test('plan switch: a session that began with no plan gets the full text when a plan folder appears', t => {
  const repo = makeRepo(t, { plan: false })
  const session_id = started(repo, 'switch')
  writePlan(repo.root, SLUG, { branch: 'fixture-branch' })
  const text = output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext
  assert.ok(text.startsWith(`WORK_CONTEXT full · 계획 폴더: ${PLAN_REL}`), text.split('\n')[0])
  assert.ok(text.includes('## 메모리 인덱스'))
  // moving to another folder (pointer) is a new plan again
  const other = writePlan(repo.root, '2026-11-25-110000-other', { branch: 'elsewhere', id: 'OTHER-PLAN' })
  fs.writeFileSync(path.join(git(repo.root, 'rev-parse', '--absolute-git-dir'), 'work-context-active'), 'docs/plans/2026-11-25-110000-other\n')
  const moved = output(postEdit(repo, session_id, path.join(other, 'status.md'))).additionalContext
  assert.ok(moved.startsWith('WORK_CONTEXT full · 계획 폴더: docs/plans/2026-11-25-110000-other') && moved.includes('OTHER-PLAN'))
})

test('subagents: a subagent sharing the session id is shown its own update, and the parent still gets the change next turn', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'sub')
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.', '서브에이전트가 고친 지시.'])
  const sub = output(hook(repo, 'post-edit', { session_id, agent_id: 'agent-1', cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: injectPathOf(repo) } })).additionalContext
  assert.ok(sub.startsWith('WORK_CONTEXT full'), 'a subagent that was never shown the plan gets all of it')
  assert.equal(hook(repo, 'post-edit', { session_id, agent_id: 'agent-1', cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: injectPathOf(repo) } }).stdout, '', 'and then only changes')
  const parent = output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext
  assert.ok(parent.startsWith('WORK_CONTEXT update · 바뀐 칸: 지시') && parent.includes('서브에이전트가 고친 지시.'), 'the parent never saw that edit, so its turn carries the column')
})

test('records: a record of another format is not trusted, even when it looks complete', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'ver')
  const file = runtime.recordPath(session_id, fs.realpathSync(repo.root), repo.env)
  const record = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(record.version, 3)
  fs.writeFileSync(file, JSON.stringify({ ...record, version: 2 }))
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.', '바뀐 지시.'])
  assert.ok(output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext.startsWith('WORK_CONTEXT full'))
  fs.writeFileSync(file, JSON.stringify({ ...record, version: 2, fingerprint: record.fingerprint }))
  assert.ok(output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext.startsWith('WORK_CONTEXT full'), 'turn does not trust it either')
})

// --- intent titles ---------------------------------------------------------------

test('intent column: one line per file with its rule titles; a file without readable titles shows its description and warns', t => {
  const repo = makeRepo(t)
  fs.writeFileSync(path.join(repo.root, 'intent/collaboration.md'), '설명: 협업 규칙 — 매번 읽는다\n\n## C1 · 결론부터 짧고 쉽게\n- 규칙: PRIVATE_C1\n- 갱신: 2026-11-20\n\n## C2 · 결정은 하나씩, 대화로 같이\n- 규칙: PRIVATE_C2\n- 갱신: 2026-11-20\n')
  fs.writeFileSync(path.join(repo.root, 'intent/empty.md'), '설명: 아직 규칙이 없는 영역 — 나중에 읽는다\n')
  const text = startText(repo, 'intent')
  const column = text.slice(text.indexOf('## 운영 결정 인덱스'), text.indexOf('## 메모리 인덱스')).trimEnd()
  assert.equal(column, [
    '## 운영 결정 인덱스', 'intent/',
    '- collaboration: C1 결론부터 짧고 쉽게 · C2 결정은 하나씩, 대화로 같이',
    '- empty: 아직 규칙이 없는 영역 — 나중에 읽는다',
    '- work: W1 픽스처 결정',
    '본문은 해당 작업 전에 그 파일을 열어 읽는다.',
  ].join('\n'))
  assert.ok(text.split('\n').includes('WORK_CONTEXT_WARN: intent intent/empty.md 규칙 제목을 읽지 못해 설명으로 대신했다'))
  assert.doesNotMatch(text, /PRIVATE_/, 'rule bodies stay in the files')
  assert.doesNotMatch(startText(makeRepo(t), 'intent-ok'), /규칙 제목을 읽지 못해/, 'a readable fixture warns nothing')
})

test('intent column: titles with a phase word group under that word once per file, and the line shrinks', t => {
  const repo = makeRepo(t)
  fs.writeFileSync(path.join(repo.root, 'intent/engineering.md'), fixture('intent/engineering.md'))
  const rendered = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'full', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(rendered.status, 0)
  const text = rendered.stdout
  const column = text.slice(text.indexOf('## 운영 결정 인덱스'), text.indexOf('## 메모리 인덱스')).trimEnd()
  const grouped = '- engineering · 설계·구현: E1 바뀔 것을 전제로 만든다 · E2 인터페이스부터 정한다 ‖ 로컬 테스트: E19 좁은 것부터 돌린다'
  assert.ok(column.split('\n').includes(grouped), column)
  assert.ok(column.split('\n').includes('- work: W1 픽스처 결정'), 'a file without phase words keeps its line')
  const naive = `- engineering: ${['E1 설계·구현: 바뀔 것을 전제로 만든다', 'E2 설계·구현: 인터페이스부터 정한다', 'E19 로컬 테스트: 좁은 것부터 돌린다'].join(' · ')}`
  assert.ok(grouped.length < naive.length, `grouped ${grouped.length} chars, ungrouped ${naive.length} chars`)
  assert.equal(column.split('설계·구현').length - 1, 1, 'the phase word is written once')
  assert.doesNotMatch(text, /PRIVATE_NEW_SHAPE/, 'rule bodies stay in the files')
})

// --- check-memory ------------------------------------------------------------------

test('check-memory: a clean memory index reports ok', t => {
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: makeRepo(t).root }), { ok: true, dangling: [], unindexed: [], duplicated: [] })
})

test('check-memory: dangling, unindexed and duplicated entries are listed by name', t => {
  const repo = makeRepo(t)
  const memory = path.join(repo.root, 'docs/memory')
  fs.mkdirSync(path.join(memory, 'nested'))
  fs.writeFileSync(path.join(memory, 'nested/new.md'), '새 노트')
  fs.writeFileSync(path.join(memory, 'MEMORY.md'), ['# 메모리 인덱스', '', '- [a](detail.md)', '- [dup](detail.md)', '- [missing](missing.md)', '- [escape](../bad.md)', '- [self](MEMORY.md)', '- [ext](https://example.invalid/y.md)', ''].join('\n'))
  const report = runtime.inspectMemoryIndex({ repoRoot: repo.root })
  assert.equal(report.ok, false)
  assert.deepEqual(report.duplicated, ['detail.md'])
  assert.deepEqual(report.unindexed, ['nested/new.md', 'other.md'])
  assert.deepEqual(report.dangling, ['../bad.md', 'missing.md'])
})

test('check-memory: sub-indexes linked from the root index carry details the root does not list', t => {
  const sub = (memory) => ({ schema_version: 1, plans: { directory: 'docs/plans' }, memory, intent: { directory: 'intent' } })
  const repo = makeRepo(t, { config: sub({ directory: 'docs/memory', index: 'MEMORY.md', subindexes: 'index' }) })
  const memory = path.join(repo.root, 'docs/memory')
  fs.mkdirSync(path.join(memory, 'index'), { recursive: true })
  fs.mkdirSync(path.join(memory, 'nested'), { recursive: true })
  for (const name of ['task.md', 'nested/deep.md', 'old.md']) fs.writeFileSync(path.join(memory, name), '본문')
  fs.writeFileSync(path.join(memory, 'MEMORY.md'), ['# 메모리 인덱스', '', '- [d](detail.md)', '- [o](other.md)', '- [testing](index/testing.md)', '- [archive](index/archive.md)', ''].join('\n'))
  fs.writeFileSync(path.join(memory, 'index/testing.md'), '- [task](../task.md)\n- [deep](../nested/deep.md)\n')
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n')
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }), { ok: true, dangling: [], unindexed: [], duplicated: [] })
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n- [again](../detail.md)\n- [task](../task.md)\n')
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }).duplicated, ['detail.md', 'task.md'])
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n')
  fs.writeFileSync(path.join(memory, 'index/orphan.md'), '- [extra](../extra.md)\n')
  fs.writeFileSync(path.join(memory, 'extra.md'), '본문')
  fs.writeFileSync(path.join(memory, 'index/testing.md'), '- [task](../task.md)\n- [deep](../nested/deep.md)\n- [nest](orphan.md)\n- [gone](../gone.md)\n')
  const broken = runtime.inspectMemoryIndex({ repoRoot: repo.root })
  assert.equal(broken.ok, false)
  assert.deepEqual(broken.unindexed, ['extra.md', 'index/orphan.md'])
  assert.deepEqual(broken.dangling, ['gone.md', 'index/orphan.md'])
  fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify(sub({ directory: 'docs/memory', index: 'MEMORY.md' })))
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }).unindexed, ['extra.md', 'index/orphan.md', 'nested/deep.md', 'old.md', 'task.md'])
  for (const bad of ['../outside', '/abs', '.']) {
    fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify(sub({ directory: 'docs/memory', index: 'MEMORY.md', subindexes: bad })))
    assert.throws(() => runtime.inspectMemoryIndex({ repoRoot: repo.root }), /memory\.subindexes/)
  }
})

test('check-memory: the CLI prints the JSON report for --project and exits 1 on findings', t => {
  const repo = makeRepo(t)
  const check = (args, root) => spawnSync(process.execPath, [SCRIPT, 'check-memory', ...args], { encoding: 'utf8', env: repo.env, cwd: root || process.cwd() })
  const clean = check(['--project', repo.root])
  assert.equal(clean.status, 0)
  assert.deepEqual(JSON.parse(clean.stdout), { ok: true, dangling: [], unindexed: [], duplicated: [] })
  fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), '# 메모리 인덱스\n\n- [a](detail.md)\n')
  const broken = check(['--project', repo.root])
  assert.equal(broken.status, 1)
  assert.deepEqual(JSON.parse(broken.stdout).unindexed, ['other.md'])
  assert.equal(check([], repo.root).status, 1, 'without --project the current directory is checked')
  const badArgs = check(['--bogus'])
  assert.equal(badArgs.status, 2)
  assert.match(badArgs.stderr, /usage: work-context/)
  const plain = makeRepo(t, { config: { schema_version: 1, plans: { directory: 'docs/plans' }, memory: false, intent: { directory: 'intent' } } })
  const off = check(['--project', plain.root])
  assert.equal(off.status, 1)
  assert.match(off.stderr, /not opted in/)
})

// --- docs: the boundary between operating decisions and memory ----------------------

test('docs: the operating-decision / memory boundary is written where agents read it', () => {
  const skill = fs.readFileSync(path.resolve(__dirname, '../skills/work-context/SKILL.md'), 'utf8')
  const upkeep = fs.readFileSync(path.resolve(__dirname, '../skills/memory-upkeep/SKILL.md'), 'utf8')
  for (const sentence of [
    "\"어기면 사용자가 '내가 정했잖아'라고 할까?\" 하면 운영 결정이다.",
    '"몰랐으면 실수할 사실·함정·판별법인가?" 하면 메모리다.',
    '운영 결정은 사용자가 정한 규칙("해라/하지 마라")이고, 에이전트가 제안해 사용자가 확인한 것만 올린다.',
    '메모리는 에이전트가 알아낸 것(함정·잘못 짚었던 원인·규칙을 실제로 어떻게 적용·판별하는지)이고, 규칙 문장만 다시 적지 않는다.',
    '담겨 있으면 운영 결정에 넣자고 제안하고 사용자 확인을 받는다. 어떻게 틀렸는지와 판별법은 메모리 노트로 쓰고 그 규칙을 가리킨다.',
  ]) assert.ok(skill.includes(sentence), `SKILL.md lacks: ${sentence}`)
  assert.ok(upkeep.includes('규칙 제목이 매 세션 운영 결정 인덱스로 들어오므로, 같은 말을 하는 노트는 매번 주입 칸에 두지 않고 주제 인덱스(작업별)로 내린다.'))
  assert.ok(upkeep.includes('규칙 제목이 매 세션 들어오지 않을 때만 매번 주입 칸에 둔다.'))
  // the table's other rows keep their meaning: spec, plan, goal rows still point where they did
  for (const row of ['spec 범위·합격 조건을 고치고 개정을 올린다.', 'plan 과업 표와 `지금:` 줄', 'inject 목표에 원문 그대로', 'spec 결정 줄을 settled 로']) assert.ok(skill.includes(row), row)
})

// --- 0.3.0: how the plan folder is written -------------------------------------------
// Three shape warnings, counted by the full injection only.

function planDirOf(repo) { return path.join(repo.root, PLAN_REL) }
function put(repo, rel, text) {
  const file = path.join(planDirOf(repo), rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}
const PLAN_HEAD = '# 계획\n\n개정: 1 · 상태: ready\n\n## 과업\n\n'
const NEW_TABLE = (...rows) => `| 번호 | 결과 | 합격 조건 | 의존 | 상태 |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`
const shapeWarns = (text) => text.split('\n').filter((line) => line.startsWith('WORK_CONTEXT_WARN:') && !/ 상한 /.test(line))

test('shape: a clean plan folder warns nothing, and a head with the 점검 and 계획 lines is still just a head', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['상태: 진행\n', '상태: 진행\n점검: 1·2번 예\n계획: [plan.md](./plan.md) · 개정 1 · 스펙: [spec.md](./spec.md) · 개정 1\n\n\n'])
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE('| T01 | 결과 | A1 | 없음 | 진행 |', '| T02 | 끝난 일 | A2 | T01 | 끝남 #7 |')}`)
  put(repo, 'design.md', '# 설계\n\n상태: 확정 · 기준 커밋: abc1234\n')
  put(repo, 'evidence/proof.md', '근거')
  put(repo, 'spec.md', '- A1 근거: [증거](evidence/proof.md)\n')
  assert.deepEqual(shapeWarns(startText(repo, 'shape-clean')), [])
})

test('shape: text under the status.md head warns with what it holds, headings and table lines counted', t => {
  const repo = makeRepo(t)
  fs.appendFileSync(statusPathOf(repo), '\n## 사용자 확인 기다림\n- 하나\n- 둘\n\n## 닫기 점검\n| 과업 | 상태 |\n| --- | --- |\n| T1 | 끝남 |\n')
  assert.deepEqual(shapeWarns(startText(repo, 'shape-body')), ['WORK_CONTEXT_WARN: status.md 머리 밑에 본문 7줄(절 제목 2 · 표 3줄) — status.md 는 머리만 둔다'])
  // blank lines alone are not a body
  const blank = makeRepo(t)
  fs.appendFileSync(statusPathOf(blank), '\n\n\n')
  assert.deepEqual(shapeWarns(startText(blank, 'shape-blank')), [])
  // a second 점검 line is not part of the head
  const twice = makeRepo(t)
  fs.appendFileSync(statusPathOf(twice), '점검: 하나\n점검: 둘\n')
  assert.deepEqual(shapeWarns(startText(twice, 'shape-twice')), ['WORK_CONTEXT_WARN: status.md 머리 밑에 본문 1줄(절 제목 0 · 표 0줄) — status.md 는 머리만 둔다'])
})

test('shape: a plan task row over 300 characters warns with its number and length; rows outside the 과업 table never count', t => {
  const repo = makeRepo(t)
  const row = (id, n) => `| ${id} | ${'가'.repeat(n - `| ${id} |  | A1 | 없음 | 진행 |`.length)} | A1 | 없음 | 진행 |`
  assert.equal(row('T01', 300).length, 300)
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE(row('T01', 300), row('T02', 301), row('T03', 450))}\n## 인계\n\n| 칸 | 값 |\n| --- | --- |\n| ${'나'.repeat(500)} | x |\n`)
  assert.deepEqual(shapeWarns(startText(repo, 'shape-rows')), ['WORK_CONTEXT_WARN: plan.md 과업 표 2줄이 300자를 넘는다 — T02 301자 · T03 450자'])
  // more than three: the first three by name, the rest counted
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE(...['T1', 'T2', 'T3', 'T4', 'T5'].map((id) => row(id, 320)))}`)
  assert.deepEqual(shapeWarns(startText(repo, 'shape-rows2')), ['WORK_CONTEXT_WARN: plan.md 과업 표 5줄이 300자를 넘는다 — T1 320자 · T2 320자 · T3 320자 외 2'])
  // no plan.md at all is not a warning
  fs.rmSync(path.join(planDirOf(repo), 'plan.md'))
  assert.deepEqual(shapeWarns(startText(repo, 'shape-rows3')), [])
})

test('shape: a card left behind for a task the plan table marks 끝남 warns; running tasks, cardless done tasks and a 끝남 inside the result text do not', t => {
  const repo = makeRepo(t)
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE(
    '| T1 | 끝난 일 | A1 | 없음 | 끝남 #12 |', '| T2 | 끝난 일 | A2 | T1 | 끝남 #13 |', '| T3 | 진행 일 | A3 | T2 | 진행 |',
    '| T4 | 끝남이라고 적힌 결과 설명 | A4 | T3 | 대기 |', '| T5 | 끝난 일 | A5 | T4 | 끝남 #14 |', '| W-T9b | 끝난 일 | A6 | T5 | 끝남 #15 |')}`)
  for (const id of ['T1', 'T2', 'T3', 'T4', 'W-T9b']) put(repo, `tasks/${id}.md`, `# ${id}\n`)
  assert.deepEqual(shapeWarns(startText(repo, 'shape-cards')), ['WORK_CONTEXT_WARN: plan.md 에서 끝남인 과업의 카드가 남아 있다 3개 — T1.md · T2.md · W-T9b.md'])
  // deleting the cards clears it
  for (const id of ['T1', 'T2', 'W-T9b']) fs.rmSync(path.join(planDirOf(repo), `tasks/${id}.md`))
  assert.deepEqual(shapeWarns(startText(repo, 'shape-cards2')), [])
  // an older table without a 상태 column: a later cell that begins with 끝남 counts
  put(repo, 'plan.md', `${PLAN_HEAD}| ID | 결과 | 끝난 것으로 보는 때 |\n| --- | --- | --- |\n| T3 | 옛 표 | 끝남 — #5 |\n| T4 | 끝남이라고 시작하는 결과 | 아직 |\n`)
  assert.deepEqual(shapeWarns(startText(repo, 'shape-cards3')), ['WORK_CONTEXT_WARN: plan.md 에서 끝남인 과업의 카드가 남아 있다 1개 — T3.md'])
})

test('shape: files the folder no longer keeps warn nothing — design files without a 상태 line, evidence no file links to', t => {
  const repo = makeRepo(t)
  put(repo, 'design.md', '# 설계\n')
  put(repo, 'design-a.md', '# 설계 가\n\n본문\n')
  put(repo, 'decisions.md', '# 결정\n\n## d1 · 하나\n')
  put(repo, 'evidence/loose.md', 'x')
  put(repo, 'evidence/dir/deeper.md', 'y')
  assert.deepEqual(shapeWarns(startText(repo, 'shape-gone')), [])
})

const dirty = (repo) => {
  fs.appendFileSync(statusPathOf(repo), '\n본문\n')
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE(`| T1 | ${'가'.repeat(320)} | A1 | 없음 | 끝남 #1 |`)}`)
  put(repo, 'tasks/T1.md', '# T1\n')
  put(repo, 'evidence/loose-with-a-long-name-for-the-warning-line.md', 'x')
  put(repo, 'design.md', '# 설계\n')
}

test('shape: three warnings are three lines, one per kind', t => {
  const repo = makeRepo(t)
  dirty(repo)
  assert.equal(shapeWarns(startText(repo, 'shape-all')).length, 3)
})

test('shape ceiling: past the host ceiling the three warnings fold into one line first, and the memory index stays whole', t => {
  const repo = makeRepo(t)
  // a folder the size of a large real project's: the text without shape warnings sits just under the ceiling
  flatMemory(repo, memoryLinesFor(repo, 9560))
  const clean = startText(repo, 'shape-fit')
  assert.ok(clean.length > 9500 && clean.length <= runtime.HARD_FULL_CHARS && !clean.includes('줄였다'), `clean text is ${clean.length} chars`)
  dirty(repo)
  const text = startText(repo, 'shape-fit2')
  assert.ok(text.length <= runtime.HARD_FULL_CHARS, `${text.length} chars`)
  assert.ok(text.includes('교훈 000 —') && !text.includes('줄였다'), 'the whole memory index is still in')
  assert.deepEqual(shapeWarns(text), ['WORK_CONTEXT_WARN: 계획 폴더 꼴 경고 3건 — 머리 밑 본문 1 · 긴 plan 줄 1 · 남은 카드 1 (render --mode full 로 전부 본다)'])
  // render lists all five below the injected text
  const rendered = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'full', '--cwd', repo.root], { encoding: 'utf8', env: repo.env }).stdout
  assert.ok(rendered.includes('꼴 경고 전부(주입에는 한 줄로 묶여 들어간다):'))
  assert.equal(rendered.split('\n').filter((line) => line.startsWith('WORK_CONTEXT_WARN: ') && !line.includes('꼴 경고') && !/ 상한 /.test(line)).length, 3)
  // under the ceiling nothing is folded, and the render adds nothing
  const small = makeRepo(t)
  dirty(small)
  assert.equal(shapeWarns(startText(small, 'shape-fit3')).length, 3)
  assert.ok(!spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'full', '--cwd', small.root], { encoding: 'utf8', env: small.env }).stdout.includes('꼴 경고 전부'))
})

test('shape ceiling: when folding is not enough the 0.2.0 order follows — memory narrows, the folded line stays', t => {
  const repo = makeRepo(t)
  sectionedMemory(repo, 5, 400)
  dirty(repo)
  const text = startText(repo, 'shape-fold2')
  assert.ok(text.length <= runtime.HARD_FULL_CHARS)
  assert.ok(text.split('\n').includes('WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절로 줄였다'))
  assert.equal(shapeWarns(text).filter((line) => line.includes('계획 폴더 꼴 경고 3건')).length, 1)
  assert.equal(shapeWarns(text).filter((line) => line.includes('끝남인 과업의 카드')).length, 0)
})

test('shape cost: the shape checks run in the full injection only; a turn and a plan-file edit never open tasks/, evidence/ or design files', t => {
  const repo = makeRepo(t)
  fs.appendFileSync(statusPathOf(repo), '\n본문\n')
  put(repo, 'plan.md', `${PLAN_HEAD}${NEW_TABLE('| T1 | 끝난 일 | A1 | 없음 | 끝남 #1 |')}`)
  put(repo, 'tasks/T1.md', '# T1\n')
  put(repo, 'evidence/loose.md', 'x')
  put(repo, 'design.md', '# 설계\n')
  const session_id = sid('cost')
  const base = { session_id, cwd: repo.root }
  const env = { ...repo.env }
  const run = (fn) => {
    const seen = []
    const real = { readdirSync: fs.readdirSync, readFileSync: fs.readFileSync, statSync: fs.statSync, existsSync: fs.existsSync }
    const watch = (name) => function (target, ...rest) { seen.push(String(target)); return real[name].call(this, target, ...rest) }
    for (const name of Object.keys(real)) fs[name] = watch(name)
    let out = ''
    try { fn((value) => { out += value }) } finally { Object.assign(fs, real) }
    return { out, seen }
  }
  const touched = (seen) => seen.filter((file) => /\/(evidence|tasks)(\/|$)|\/design[^/]*\.md$/.test(file))
  // control: the full injection does look at tasks/, and does warn; evidence/ and design files are no longer read
  const full = run((writeStdout) => runtime.runSessionStart({ input: { ...base, hook_event_name: 'SessionStart', source: 'startup' }, env, writeStdout }))
  assert.ok(touched(full.seen).some((file) => file.includes('/tasks/')), 'the spy sees the full injection look at tasks/')
  assert.ok(!full.seen.some((file) => /\/evidence(\/|$)|\/design[^/]*\.md$/.test(file)), 'evidence/ and design files are never read')
  assert.equal(shapeWarns(JSON.parse(full.out).hookSpecificOutput.additionalContext).length, 2, 'body and done card')
  // a turn
  const turn = run((writeStdout) => runtime.runTurn({ input: { ...base, hook_event_name: 'UserPromptSubmit' }, env, writeStdout }))
  assert.equal(turn.out, '')
  assert.deepEqual(touched(turn.seen), [], 'the turn reads none of them')
  // an edit of a plan file that re-injects one column
  patchFile(statusPathOf(repo), ['다음 한 가지: 훅 스크립트를 작성한다', '다음 한 가지: 시험을 쓴다'])
  const edit = run((writeStdout) => runtime.runPostEdit({ input: { ...base, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: statusPathOf(repo) } }, env, writeStdout }))
  const text = JSON.parse(edit.out).hookSpecificOutput.additionalContext
  assert.match(text, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  assert.doesNotMatch(text, /WORK_CONTEXT_WARN/)
  assert.deepEqual(touched(edit.seen), [], 'the plan-file edit reads none of them')
  // an edit of some other file reads nothing of the plan folder
  const other = run((writeStdout) => runtime.runPostEdit({ input: { ...base, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(repo.root, 'src/a.js') } }, env, writeStdout }))
  assert.equal(other.out, '')
  assert.deepEqual(touched(other.seen), [])
})

test('docs 0.8.0: the structure agents copy — roles, templates, no user-quote or design file', () => {
  const dir = path.resolve(__dirname, '../skills/work-context')
  const read = (rel) => fs.readFileSync(path.join(dir, rel), 'utf8')
  const skill = read('SKILL.md')
  for (const heading of ['## 2. 문서 역할 — 한 사실은 한 곳', '## 4. 사용자 말을 적는 법', '## 6. 점검 세션과 완료 검토', '## 11. 더 읽을 곳', '## 12. 스킬 자체가 문제일 때']) assert.ok(skill.split('\n').includes(heading), heading)
  // writing: answer first, judged by meaning, small work gets no folder, a card carries only its task
  for (const line of ['첫 도구 호출 전에 사용자 말에 대한 답', '적을지는 말의 꼴이 아니라 뜻으로 가른다', '계획 폴더를 만들지 않는다', '걸리는 줄만 옮긴다']) assert.ok(skill.includes(line), line)
  // templates: status is four head lines, plan has its 지금 line right above the task table
  const status = read('assets/status-template.md').split('\n')
  assert.deepEqual(status.slice(2, 6).map((l) => l.split(':')[0]), ['작업 id', '맡은 쪽', '상태', '브랜치'])
  assert.doesNotMatch(read('assets/status-template.md'), /^\|/m, 'the status template has no table')
  assert.match(read('assets/plan-template.md'), /^지금: .*\n## 과업\n/m)
  assert.ok(read('assets/plan-template.md').includes('| 번호 | 결과 | 합격 조건 | 선행 | 상태 |'))
  assert.ok(read('assets/plan-template.md').includes('대기 · 진행 · 막힘 · 확인 필요 · 끝남 #PR'))
  for (const gone of ['assets/decisions-template.md', 'assets/design-template.md', 'assets/small-example.md']) assert.equal(fs.existsSync(path.join(dir, gone)), false, gone)
  for (const rel of ['SKILL.md', 'references/writing.md', 'references/execution.md', 'assets/plan-template.md', 'assets/task-template.md']) assert.doesNotMatch(read(rel), /decisions\.md|design\.md|\(d[0-9N]\)|다음 단계 입력/, rel)
  // extra planning goes into spec; a second redo stops the review loop
  assert.ok(read('references/writing.md').includes('설계만 담는 파일을 따로 만들지 않는다.'))
  assert.ok(read('references/writing.md').includes('같은 설계가 검토에서 두 번 "다시" 면 다음 판을 쓰거나 맡기지 않는다.'))
})

// --- 0.4.0: stale directives keep warning every turn ----------------------------------
function turnText(repo, session_id) { return output(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' })).additionalContext }

test('turns repeat directive warnings, and nothing else, until the column is fixed', t => {
  const repo = makeRepo(t)
  const line = (n) => `- ${'가'.repeat(n - 2)}`
  const WARN = 'WORK_CONTEXT_WARN: 지시 2번째 줄 151자 — 상한 150'
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.\n순서대로 진행한다.', `${line(150)}\n${line(151)}`])
  const session_id = started(repo, 'rep1')
  assert.equal(turnText(repo, session_id), WARN)
  assert.equal(turnText(repo, session_id), WARN)
  patchFile(injectPathOf(repo), [line(151), line(150)])
  const fixed = turnText(repo, session_id)
  assert.ok(fixed.startsWith('WORK_CONTEXT update · 바뀐 칸: 지시\n') && fixed.includes('## 지시'), 'the fixed column goes out once')
  assert.doesNotMatch(fixed, /WORK_CONTEXT_WARN/)
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('a directive past its end date warns every turn; a future end date does not', t => {
  const repo = makeRepo(t)
  const PAST = 'WORK_CONTEXT_WARN: 지시 1번째 줄 끝난 날 지남(2000-01-01) — 이번 턴에 걷어 낸다'
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.\n순서대로 진행한다.', '- 지난 지시 (끝: 2000-01-01) (d1)\n- 남은 지시 (끝: 2999-12-31) (d2)'])
  const session_id = sid('rep2')
  const full = output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(full.split('\n').includes(PAST))
  assert.doesNotMatch(full, /지시 2번째 줄 끝난 날/)
  for (let i = 0; i < 2; i += 1) {
    const turn = turnText(repo, session_id)
    assert.ok(turn.split('\n').includes(PAST), `turn ${i + 1} warns`)
    assert.doesNotMatch(turn, /지시 2번째 줄 끝난 날/)
  }
})

test('a stage change reminds once right after the edit and never again on the turns that follow', t => {
  const repo = makeRepo(t)
  const session_id = started(repo, 'rep3')
  patchFile(statusPathOf(repo), ['지금 단계: 구현 중', '지금 단계: 검증 중'])
  assert.ok(output(postEdit(repo, session_id, statusPathOf(repo))).additionalContext.includes(OLD_REMIND))
  for (let i = 0; i < 3; i += 1) assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '', `turn ${i + 1}`)
  // a stage edit the hooks did not see reminds once, on the turn that first sees it
  patchFile(statusPathOf(repo), ['지금 단계: 검증 중', '지금 단계: 병합 중'])
  assert.ok(turnText(repo, session_id).includes(OLD_REMIND))
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('render --mode short shows directive warnings without a session', t => {
  const repo = makeRepo(t)
  patchFile(injectPathOf(repo), ['픽스처 지시 본문이다.\n순서대로 진행한다.', `- ${'가'.repeat(149)}`])
  const short = spawnSync(process.execPath, [SCRIPT, 'render', '--mode', 'short', '--cwd', repo.root], { encoding: 'utf8', env: repo.env })
  assert.equal(short.status, 0)
  assert.ok(short.stdout.split('\n').includes('WORK_CONTEXT_WARN: 지시 1번째 줄 151자 — 상한 150'))
  assert.doesNotMatch(short.stdout, /단계가 바뀐 뒤/)
})

// --- 0.5.0: a head below extra lines, head length every turn, the always memory lines ------------
test('head position: an extra blank line or a section above the head still finds the plan folder and warns every turn until fixed', t => {
  const repo = makeRepo(t)
  const warnOf = (text) => text.split('\n').filter((line) => line.includes('머리가') && line.startsWith('WORK_CONTEXT_WARN:'))
  const WARN = (n) => `WORK_CONTEXT_WARN: ${PLAN_REL}/status.md: 머리가 ${n}번째 줄에서 시작한다 — 제목 바로 다음 빈 줄 하나 뒤(3번째 줄)에 머리를 둔다`
  patchFile(statusPathOf(repo), ['\n\n작업 id:', '\n\n\n작업 id:'])
  const blank = startText(repo, 'hp1')
  assert.ok(blank.includes(`계획 폴더: ${PLAN_REL}`), 'one more blank line keeps the folder')
  assert.ok(blank.includes('작업 id: FIXTURE-T03'))
  assert.deepEqual(warnOf(blank), [WARN(4)])
  patchFile(statusPathOf(repo), ['\n\n\n작업 id:', '\n\n## 돌아오면 볼 것\n\n- 무엇을 볼지\n\n작업 id:'])
  const session_id = sid('hp2')
  const section = output(hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(section.includes(`계획 폴더: ${PLAN_REL}`), 'a section above the head keeps the folder')
  assert.deepEqual(warnOf(section), [WARN(7)])
  assert.deepEqual(warnOf(turnText(repo, session_id)), [WARN(7)], 'the short turn repeats it')
  patchFile(statusPathOf(repo), ['\n\n## 돌아오면 볼 것\n\n- 무엇을 볼지\n\n작업 id:', '\n\n작업 id:'])
  postEdit(repo, session_id, statusPathOf(repo))
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('head position: a head line that breaks below the moved head lists the folder as unreadable instead of hiding it', t => {
  const repo = makeRepo(t)
  patchFile(statusPathOf(repo), ['\n\n작업 id:', '\n\n## 먼저 볼 것\n\n작업 id:'], ['상태: 진행', '상태: 모름'])
  const text = startText(repo, 'hp3')
  assert.ok(text.includes('계획 폴더: 없음'))
  assert.ok(text.includes(`- ${PLAN_REL} — ${PLAN_REL}/status.md: '상태:' 값이 '진행|멈춤|끝남'이 아니다`))
})

test('head length warnings repeat every turn until the head is fixed', t => {
  const repo = makeRepo(t)
  const long = `다음 한 가지: ${'다'.repeat(160)}`
  patchFile(statusPathOf(repo), ['다음 한 가지: 훅 스크립트를 작성한다', long])
  const session_id = started(repo, 'hl1')
  const expected = 'WORK_CONTEXT_WARN: 다음 한 가지 160자 — 상한 150'
  assert.equal(turnText(repo, session_id), expected)
  assert.equal(turnText(repo, session_id), expected)
  patchFile(statusPathOf(repo), [long, '다음 한 가지: 시험을 쓴다'])
  postEdit(repo, session_id, statusPathOf(repo))
  assert.equal(hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }).stdout, '')
})

test('memory: a first section too big whole keeps every link title before the pointer, and the pointer says the always lines are out', t => {
  const repo = makeRepo(t)
  memoryFile(repo, ['# 메모리 인덱스', '', '## 매번 적용', '', ...Array.from({ length: 40 }, (_, i) => `- [항상 ${pad(i)}](always-${pad(i)}.md) — ${'설명'.repeat(100)}`), '', '## 작업별 인덱스', '', ...Array.from({ length: 50 }, (_, i) => `- [작업 ${pad(i)}](topic-${pad(i)}.md) — 설명`)])
  const text = startText(repo, 'm9')
  assert.ok(text.length <= runtime.HARD_FULL_CHARS, `${text.length} chars`)
  assert.ok(text.includes('### 매번 적용\n- [항상 000](always-000.md)\n') && text.includes('- [항상 039](always-039.md)'), 'every always line keeps its title')
  assert.doesNotMatch(text, /설명설명|작업 000|잘림/)
  assert.ok(text.split('\n').includes('WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절의 제목만으로 줄였다'))
  sectionedMemory(repo, 400, 5)
  const pointer = startText(repo, 'm9b')
  assert.ok(pointer.length <= runtime.HARD_FULL_CHARS)
  assert.ok(pointer.split('\n').includes(MEMORY_POINTER_WARN), 'the pointer warning names what is out and what to do')
})

// --- 0.6.0: the memory index rides its own hook on Claude Code -------------------------------------
// Claude Code measures each hook's additionalContext string on its own, so the index gets a whole
// ceiling to itself instead of sharing one with the plan columns and the intent index.
function hookArgs(repo, args, input) {
  const result = spawnSync(process.execPath, [SCRIPT, ...args], { input: JSON.stringify(input), encoding: 'utf8', env: repo.env })
  assert.equal(result.status, 0, `${args.join(' ')} exited ${result.status}: ${result.stderr}`)
  return result
}
const startOf = (repo, tag) => ({ session_id: sid(tag), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
const turnOf = (repo, tag) => ({ session_id: sid(tag), cwd: repo.root, hook_event_name: 'UserPromptSubmit' })
const splitStart = (repo, tag) => output(hookArgs(repo, ['session-start', '--split-memory'], startOf(repo, tag))).additionalContext
const memoryStart = (repo, tag) => output(hookArgs(repo, ['session-start-memory'], startOf(repo, tag)))

test('memory hook: with --split-memory the full text leaves the index out and session-start-memory carries it whole', t => {
  const repo = makeRepo(t)
  const main = splitStart(repo, 'm1')
  assert.match(main, /WORK_CONTEXT full/)
  assert.ok(main.includes('## 운영 결정 인덱스') && main.includes('## 지시'), 'the other columns stay')
  assert.ok(!main.includes('## 메모리 인덱스') && !main.includes('픽스처 교훈'), 'no memory column in the split full text')
  const memory = memoryStart(repo, 'm1')
  assert.equal(memory.hookEventName, 'SessionStart')
  assert.ok(memory.additionalContext.startsWith(`WORK_CONTEXT memory · checkout: ${fs.realpathSync(repo.root)}\n\n## 메모리 인덱스\ndocs/memory/MEMORY.md\n`), memory.additionalContext.slice(0, 200))
  for (const needle of ['- [픽스처 교훈](detail.md)', '- [다른 교훈](other.md)', '해당 줄의 상세 파일은 그 작업 전에 연다.']) assert.ok(memory.additionalContext.includes(needle), `missing: ${needle}`)
  assert.doesNotMatch(memory.additionalContext, /WORK_CONTEXT_WARN|## 목표|## 운영 결정 인덱스/)
  assert.ok(startText(repo, 'm1-joint').includes('## 메모리 인덱스'), 'without the flag the index stays in the one text (Codex, Muse)')
})

test('memory hook: an index that one shared text had to narrow stays whole in its own string', t => {
  const repo = makeRepo(t)
  sectionedMemory(repo, 5, 245)
  assert.ok(startText(repo, 'm2-joint').includes('나머지 절은 한도에 맞춰 줄였다'), 'the shared text narrows this index')
  const main = splitStart(repo, 'm2')
  assert.doesNotMatch(main, /줄였다|잘림|WORK_CONTEXT_WARN: 전체/)
  const memory = memoryStart(repo, 'm2').additionalContext
  assert.ok(memory.length <= runtime.HARD_FULL_CHARS, `memory text is ${memory.length} chars`)
  assert.ok(memory.includes('### 매번 적용') && memory.includes('### 작업별 인덱스') && memory.includes('작업 000') && memory.includes('작업 244'), 'every section and line is in')
  assert.doesNotMatch(memory, /줄였다|잘림|WORK_CONTEXT_WARN/)
})

test('memory hook: an index too big even on its own narrows by the same steps and says so', t => {
  const repo = makeRepo(t)
  sectionedMemory(repo, 5, 400)
  const memory = memoryStart(repo, 'm3').additionalContext
  assert.ok(memory.length <= runtime.HARD_FULL_CHARS, `memory text is ${memory.length} chars`)
  assert.ok(memory.includes('### 매번 적용') && memory.includes('- [항상 004 — 매번 읽는다](always-004.md)'), 'the first section stays whole')
  assert.ok(!memory.includes('### 작업별 인덱스') && !memory.includes('작업 000'))
  assert.ok(memory.includes('나머지 절은 한도에 맞춰 줄였다 — docs/memory/MEMORY.md 를 직접 연다'))
  assert.ok(memory.split('\n').includes('WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절로 줄였다'))
  sectionedMemory(repo, 400, 5)
  const pointer = memoryStart(repo, 'm3b').additionalContext
  assert.ok(pointer.includes('- [항상 399 — 매번 읽는다](always-399.md)') || pointer.split('\n').includes(MEMORY_POINTER_WARN), 'a first section too big keeps its titles or says the always lines are out')
  assert.ok(pointer.length <= runtime.HARD_FULL_CHARS)
})

test('memory hook: turn-memory speaks once for a session never shown the index, stays silent after session-start-memory and without a session id', t => {
  const repo = makeRepo(t)
  memoryStart(repo, 'm4a')
  assert.equal(hookArgs(repo, ['turn-memory'], turnOf(repo, 'm4a')).stdout, '', 'shown at session start: nothing on the turn')
  const first = output(hookArgs(repo, ['turn-memory'], turnOf(repo, 'm4b')))
  assert.equal(first.hookEventName, 'UserPromptSubmit')
  assert.ok(first.additionalContext.startsWith('WORK_CONTEXT memory') && first.additionalContext.includes('- [픽스처 교훈](detail.md)'))
  assert.equal(hookArgs(repo, ['turn-memory'], turnOf(repo, 'm4b')).stdout, '', 'once per session')
  const compact = output(hookArgs(repo, ['session-start-memory'], { ...startOf(repo, 'm4b'), source: 'compact' }))
  assert.ok(compact.additionalContext.includes('- [픽스처 교훈](detail.md)'), 'session start (compact too) always carries it')
  const bare = { cwd: repo.root, hook_event_name: 'UserPromptSubmit' }
  for (let i = 0; i < 2; i++) assert.equal(hookArgs(repo, ['turn-memory'], bare).stdout, '', 'no session id: a turn repeats nothing')
})

test('memory hook: no memory setting or no config prints nothing, and an unreadable index says so', t => {
  const { memory: _memory, ...withoutMemory } = CONFIG
  const off = makeRepo(t, { config: withoutMemory })
  assert.equal(hookArgs(off, ['session-start-memory'], startOf(off, 'm5a')).stdout, '')
  assert.equal(hookArgs(off, ['turn-memory'], turnOf(off, 'm5a')).stdout, '')
  const none = makeRepo(t, { config: null })
  assert.equal(hookArgs(none, ['session-start-memory'], startOf(none, 'm5b')).stdout, '')
  const broken = makeRepo(t)
  fs.rmSync(path.join(broken.root, 'docs/memory/MEMORY.md'))
  assert.ok(memoryStart(broken, 'm5c').additionalContext.includes('docs/memory/MEMORY.md 읽기 실패'))
})

test('memory hook: the turn and plan-edit full texts leave the index out under --split-memory too', t => {
  const repo = makeRepo(t)
  const turn = output(hookArgs(repo, ['turn', '--split-memory'], turnOf(repo, 'm6a'))).additionalContext
  assert.match(turn, /WORK_CONTEXT full/)
  assert.ok(!turn.includes('## 메모리 인덱스'))
  const edit = { session_id: sid('m6b'), cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: path.join(repo.root, PLAN_REL, 'inject.md') } }
  const post = output(hookArgs(repo, ['post-edit', '--split-memory'], edit)).additionalContext
  assert.match(post, /WORK_CONTEXT full/)
  assert.ok(!post.includes('## 메모리 인덱스'))
})

test('memory hook: Claude hooks.json splits the index out on session start and on the turn; Codex keeps the one text', () => {
  const hooksDir = path.resolve(__dirname, '../hooks')
  const claude = JSON.parse(fs.readFileSync(path.join(hooksDir, 'hooks.json'), 'utf8'))
  const codex = JSON.parse(fs.readFileSync(path.join(hooksDir, 'codex.json'), 'utf8'))
  const commands = (file, event) => file.hooks[event].flatMap((group) => group.hooks.map((h) => h.command.replace(/^.*work-context\.cjs" /, '')))
  assert.deepEqual(commands(claude, 'SessionStart'), ['session-start --split-memory --host claude', 'session-start-memory'])
  assert.deepEqual(commands(claude, 'UserPromptSubmit'), ['turn --split-memory', 'turn-memory'])
  assert.deepEqual(commands(claude, 'PostToolUse'), ['post-edit --split-memory'])
  assert.deepEqual(['SessionStart', 'UserPromptSubmit', 'PostToolUse'].flatMap((event) => commands(codex, event)), ['session-start --host codex', 'turn', 'post-edit'])
})


// --- 방향: the user's words on what the result must and must not look like ---------------------------------
const DIR_LINES = [
  '- 시험 고르기는 모듈 선언으로 한다 — "모듈 단위로 쪼개서 재사용" · 어기면: 고르기 코드가 import 를 따라간 파일 목록을 쓴다',
  '- import 를 따라가 지도를 만들지 않는다 — "임포트로 지도 만드는 걸 피하자" · 어기면: 지도 줄이 import 닫힘에서 나온다',
]
const DIR_HEAD = '## 방향 — 내보내는 것(커밋·PR·일꾼 지시서)이 이 줄과 어긋나면 내보내지 않고 그 하나만 사용자에게 묻는다. 방향은 사용자만 바꾼다'
function withDirection(repo, lines = DIR_LINES, file = injectPathOf(repo)) {
  patchFile(file, ['## 지시', `## 방향\n${lines.join('\n')}\n\n## 지시`])
}
function preDispatch(repo, command) {
  return hook(repo, 'pre-dispatch', { session_id: sid('pd'), cwd: repo.root, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } })
}
const decision = (result) => (result.stdout.trim() ? JSON.parse(result.stdout).hookSpecificOutput : null)
const fullOf = (repo, tag) => output(hook(repo, 'session-start', { session_id: sid(tag), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext

test('direction: the full text carries the 방향 column right after 목표; a folder without one shows no column', t => {
  const plain = makeRepo(t)
  assert.doesNotMatch(fullOf(plain, 'dir-none'), /## 방향/)
  const repo = makeRepo(t)
  withDirection(repo)
  const text = fullOf(repo, 'dir-full')
  for (const line of DIR_LINES) assert.ok(text.includes(line), `missing: ${line}`)
  assert.ok(text.indexOf('## 목표') < text.indexOf(DIR_HEAD) && text.indexOf(DIR_HEAD) < text.indexOf('## 지금'), '목표 → 방향 → 지금')
  assert.doesNotMatch(text, /WORK_CONTEXT_WARN/)
})

test('direction: a 방향 edit re-injects that column once; an edit elsewhere leaves it out; removing it says so', t => {
  const repo = makeRepo(t)
  withDirection(repo, [DIR_LINES[0]])
  const session_id = started(repo, 'dir-edit')
  patchFile(injectPathOf(repo), ['순서대로 진행한다.', '순서대로 진행한다. 바꿈'])
  const other = output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext
  assert.match(other, /바뀐 칸: 지시/)
  assert.ok(!other.includes(DIR_HEAD), 'an edit of 지시 does not repeat 방향')
  patchFile(injectPathOf(repo), [DIR_LINES[0], DIR_LINES[1]])
  const changed = output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext
  assert.ok(changed.includes(DIR_HEAD) && changed.includes(DIR_LINES[1]), changed)
  assert.equal(postEdit(repo, session_id, injectPathOf(repo)).stdout, '', 'nothing new, nothing said')
  const text = fs.readFileSync(injectPathOf(repo), 'utf8').replace(/## 방향\n[\s\S]*?\n\n(?=## 지시)/, '')
  fs.writeFileSync(injectPathOf(repo), text)
  assert.match(output(postEdit(repo, session_id, injectPathOf(repo))).additionalContext, /방향 칸을 지웠다/)
})

test('direction: a checkpoint command carries the 방향 lines after the reminder; no 방향 column keeps the reminder alone', t => {
  const repo = makeRepo(t)
  withDirection(repo)
  const session_id = started(repo, 'dir-cp')
  const text = output(shell(repo, session_id, 'git push -u origin x')).additionalContext
  assert.ok(text.startsWith(REMINDER('git push')), text)
  assert.ok(text.includes(DIR_HEAD) && DIR_LINES.every((line) => text.includes(line)), text)
})

test('dispatch gate: a worker launch whose brief leaves out a 방향 line is denied with the missing lines', t => {
  const repo = makeRepo(t)
  withDirection(repo)
  fs.writeFileSync(path.join(repo.root, 'brief.md'), `# T5\n\n${DIR_LINES[0]}\n\n할 일: 지도 줄을 채운다\n`)
  const out = decision(preDispatch(repo, 'orca orchestration worker-start --task-file brief.md --json'))
  assert.equal(out.permissionDecision, 'deny')
  assert.ok(out.permissionDecisionReason.includes(DIR_LINES[1]) && !out.permissionDecisionReason.includes(DIR_LINES[0]), out.permissionDecisionReason)
  assert.match(out.permissionDecisionReason, /방향: 해당 없음/)
  const rewrapped = `# T5\n\n## 방향\n${DIR_LINES.map((line) => line.replace(/ /g, '\n  ')).join('\n')}\n`
  fs.writeFileSync(path.join(repo.root, 'brief.md'), rewrapped)
  assert.equal(decision(preDispatch(repo, 'orca orchestration worker-start --task-file=brief.md')), null, 'the lines copied, however wrapped, pass')
})

test('dispatch gate: an inline brief, an exempt line, no 방향 column, other commands and a non-plan checkout all pass', t => {
  const repo = makeRepo(t)
  withDirection(repo)
  const inline = `orca orchestration worker-start --spec "${DIR_LINES.join(' ').replace(/"/g, '\\"')}"`
  assert.equal(decision(preDispatch(repo, inline)), null)
  assert.equal(decision(preDispatch(repo, 'orca orchestration worker-start --spec "방향: 해당 없음 — 문서 오타 하나"')), null)
  for (const command of ['git push', 'orca status --json', 'echo orca orchestration worker-start']) assert.equal(decision(preDispatch(repo, command)), null, command)
  const plain = makeRepo(t)
  assert.equal(decision(preDispatch(plain, 'orca orchestration worker-start --spec "x"')), null, 'no 방향 column')
  const bare = makeRepo(t, { config: null })
  assert.equal(decision(preDispatch(bare, 'orca orchestration worker-start --spec "x"')), null, 'no config')
})

test('dispatch gate: .work-context.json dispatch.commands replaces the default launch list', t => {
  const repo = makeRepo(t, { config: { ...CONFIG, dispatch: { commands: ['herdr spawn'] } } })
  withDirection(repo)
  assert.equal(decision(preDispatch(repo, 'herdr spawn --brief "할 일 하나"')).permissionDecision, 'deny')
  assert.equal(decision(preDispatch(repo, 'orca orchestration worker-start --spec "x"')), null, 'the default is replaced')
})

test('dispatch after launch: hosts that cannot deny get a warning with the missing lines and the 방향 column', t => {
  const repo = makeRepo(t)
  withDirection(repo)
  const session_id = started(repo, 'dir-post')
  const text = output(shell(repo, session_id, 'orca orchestration worker-start --spec "지도 줄을 채운다"')).additionalContext
  assert.match(text, /WORK_CONTEXT_WARN: 띄운 일꾼의 지시서에 방향 2줄이 없다/)
  assert.ok(text.includes(DIR_HEAD), text)
})

test('linked folder: 방향 lines of a folder this one points at must move here, or the folder is named as not applying', t => {
  const repo = makeRepo(t)
  const OLD = '2026-11-01-000000-old'
  const oldDir = writePlan(repo.root, OLD, { branch: 'old-branch', status: '끝남' })
  withDirection(repo, DIR_LINES, path.join(oldDir, 'inject.md'))
  patchFile(injectPathOf(repo), ['픽스처 읽을 곳 본문이다.', `픽스처 읽을 곳 본문이다.\n- [옛 계획](../${OLD}/plan.md) — 언제 읽는지: 지난 결정을 볼 때`])
  const warned = shapeWarns(fullOf(repo, 'dir-link-1'))
  assert.equal(warned.length, 1, warned.join('\n'))
  assert.match(warned[0], new RegExp(`가리키는 ${OLD} 의 방향 2줄이 이 폴더 방향 칸에 없다`))
  withDirection(repo, [DIR_LINES[0]])
  assert.match(shapeWarns(fullOf(repo, 'dir-link-2'))[0], /방향 1줄이/)
  patchFile(injectPathOf(repo), [DIR_LINES[0], `${DIR_LINES[0]}\n- ${OLD}: 걸리지 않음 — 다른 일이다`])
  assert.deepEqual(shapeWarns(fullOf(repo, 'dir-link-3')), [], 'naming the folder clears it')
  const copied = makeRepo(t)
  const oldCopy = writePlan(copied.root, OLD, { branch: 'old-branch', status: '끝남' })
  withDirection(copied, DIR_LINES, path.join(oldCopy, 'inject.md'))
  withDirection(copied)
  patchFile(injectPathOf(copied), ['픽스처 읽을 곳 본문이다.', `- [옛 계획](../${OLD}/spec.md)`])
  assert.deepEqual(shapeWarns(fullOf(copied, 'dir-link-4')), [], 'copied lines clear it')
})

test('direction: a 방향 line over 300 characters warns, and the warning never blocks', t => {
  const repo = makeRepo(t)
  withDirection(repo, [`- ${'가'.repeat(310)}`])
  assert.match(fullOf(repo, 'dir-long'), /WORK_CONTEXT_WARN: 방향 1번째 줄 312자 — 상한 300/)
})
