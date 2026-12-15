'use strict'
// T04 adapter tests: Muse hook normalization + truncation, apply_patch
// post-edit extraction, and the Codex/Muse manifests. Helpers are copied
// from work-context.test.cjs (that file stays untouched).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync } = require('node:child_process')
const runtime = require('../scripts/work-context.cjs')

const SCRIPT = path.resolve(__dirname, '../scripts/work-context.cjs')
const MUSE_HOOK = path.resolve(__dirname, '../hooks/muse-hook.cjs')
const FIXTURES = path.resolve(__dirname, 'fixtures')
const CHECKLIST = fs.readFileSync(path.resolve(__dirname, '../skills/work-context/assets/checklist.md'), 'utf8').trim()
const SLUG = '2026-11-24-120000-fixture'
const PLAN_REL = `docs/plans/${SLUG}`
const CONFIG = { schema_version: 1, plans: { directory: 'docs/plans' }, memory: { directory: 'docs/memory', index: 'MEMORY.md' }, intent: { directory: 'intent' } }
const TRUNCATED_LINE = 'WORK_CONTEXT_TRUNCATED: 계획 폴더의 inject.md · status.md 와 두 인덱스를 직접 연다'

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

// Muse never sets CLAUDE_PLUGIN_DATA; mirror production by isolating the
// runtime-default record directory in a fresh XDG cache per test.
function museEnv(t, repo) {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-muse-cache-'))
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }))
  const env = { ...repo.env, XDG_CACHE_HOME: cache }
  delete env.CLAUDE_PLUGIN_DATA
  return env
}

function hookMuse(mode, input, env) {
  const result = spawnSync(process.execPath, [MUSE_HOOK, mode], { input: JSON.stringify(input), encoding: 'utf8', env })
  assert.equal(result.status, 0, `muse mode ${mode} exited ${result.status}: ${result.stderr}`)
  return result
}

function output(result) {
  assert.ok(result.stdout.length > 0, 'expected hook JSON on stdout')
  return JSON.parse(result.stdout).hookSpecificOutput
}

test('a) muse-hook session-start normalizes sessionID+workspacePaths and ignores CLAUDE_PROJECT_DIR', t => {
  const repo = makeRepo(t)
  const other = makeRepo(t, { branch: 'other-branch' })
  const otherStatus = path.join(other.root, PLAN_REL, 'status.md')
  fs.writeFileSync(otherStatus, fs.readFileSync(otherStatus, 'utf8').replace('작업 id: FIXTURE-T03', '작업 id: OTHER-PLAN'))
  const env = { ...museEnv(t, repo), CLAUDE_PROJECT_DIR: other.root }
  const sessionID = sid('muse-a')
  const full = output(hookMuse('session-start', { sessionID, workspacePaths: [repo.root], hook_event_name: 'SessionStart', source: 'startup' }, env))
  assert.equal(full.hookEventName, 'SessionStart')
  assert.match(full.additionalContext, /WORK_CONTEXT full/)
  assert.ok(full.additionalContext.includes('작업 id: FIXTURE-T03'), 'right repo plan injected')
  assert.ok(!full.additionalContext.includes('OTHER-PLAN'), 'CLAUDE_PROJECT_DIR repo ignored')
  assert.ok(full.additionalContext.includes(`checkout: ${fs.realpathSync(repo.root)}`))
  assert.equal(hookMuse('turn', { sessionID, workspacePaths: [repo.root], hook_event_name: 'UserPromptSubmit' }, env).stdout, '', 'a turn with nothing new says nothing')
})

test('b) muse-hook keeps the envelope inside its byte budget with a visible cut note, memory narrowed before anything is cut', t => {
  const repo = makeRepo(t)
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  const big = Array.from({ length: 600 }, (_, i) => `목표 줄 ${i} — ${'가'.repeat(40)}`).join('\n')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 목표 둘째 줄이다.', `픽스처 목표 둘째 줄이다.\n${big}`))
  const result = hookMuse('session-start', { sessionID: sid('muse-b'), workspacePaths: [repo.root], hook_event_name: 'SessionStart', source: 'startup' }, museEnv(t, repo))
  assert.ok(Buffer.byteLength(result.stdout, 'utf8') <= 16000, `envelope is ${Buffer.byteLength(result.stdout, 'utf8')} bytes`)
  const parsed = JSON.parse(result.stdout)
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'SessionStart')
  const lines = parsed.hookSpecificOutput.additionalContext.split('\n')
  assert.ok(lines.at(-1).startsWith('잘림: '), `last line: ${lines.at(-1)}`)
  assert.ok(lines.at(-1).includes('메모리'), 'the note names the lost memory index')
})

test('b2) muse: a text that is too big for 16,000 bytes but fine for Claude narrows the memory index instead of cutting it', t => {
  const repo = makeRepo(t)
  const lines = ['# 메모리 인덱스', '', '## 매번 적용', '']
  for (let i = 0; i < 6; i++) lines.push(`- [항상 ${i} — 매번 읽는 교훈](always-${i}.md)`)
  lines.push('', '## 작업별 인덱스', '')
  for (let i = 0; i < 190; i++) lines.push(`- [작업 ${i} — 설명이 조금 길다](topic-${i}.md)`)
  fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), lines.join('\n'))
  const injectPath = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(injectPath, fs.readFileSync(injectPath, 'utf8').replace('픽스처 지시 본문이다.', Array.from({ length: 12 }, (_, i) => `- 지시 ${i} ${'나'.repeat(120)}`).join('\n')))
  const claude = output(hook(repo, 'session-start', { session_id: sid('b2-claude'), cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })).additionalContext
  assert.ok(claude.includes('작업 189 —') && claude.length <= runtime.HARD_FULL_CHARS && Buffer.byteLength(claude, 'utf8') > 16000, 'fits Claude whole but not Muse')
  const result = hookMuse('session-start', { sessionID: sid('b2'), workspacePaths: [repo.root], hook_event_name: 'SessionStart', source: 'startup' }, museEnv(t, repo))
  assert.ok(Buffer.byteLength(result.stdout, 'utf8') <= 16000)
  const text = output(result).additionalContext
  assert.ok(text.includes('- [항상 5 — 매번 읽는 교훈](always-5.md)'), 'the always-apply section survives for Muse')
  assert.ok(!text.includes('작업 0 —'))
  assert.ok(text.split('\n').includes('WORK_CONTEXT_WARN: 호스트 한도에 맞춰 메모리 인덱스를 첫 절로 줄였다'))
  assert.ok(!text.includes('WORK_CONTEXT_TRUNCATED'), 'the adapter fallback never had to run')
  assert.ok(text.includes('픽스처 목표 첫 줄이다.') && text.includes('지시 11 '), 'goal and directives stay whole')
})

test('c) post-edit understands apply_patch tool_input', t => {
  const repo = makeRepo(t)
  const session_id = sid('c-apply')
  const base = { session_id, cwd: repo.root, hook_event_name: 'PostToolUse' }
  hook(repo, 'session-start', { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup' })
  const patchFor = (file) => ({ command: ['apply_patch', `*** Begin Patch\n*** Update File: ${file}\n@@ -1 +1 @@\n-old\n+new\n*** End Patch`] })
  const postEdit = (tool_input) => hook(repo, 'post-edit', { ...base, tool_name: 'apply_patch', tool_input })
  assert.equal(postEdit(patchFor(`${PLAN_REL}/status.md`)).stdout, '', 'unchanged plan file prints nothing')
  const statusPath = path.join(repo.root, PLAN_REL, 'status.md')
  const injectAbs = path.join(repo.root, PLAN_REL, 'inject.md')
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('지금 단계: 구현 중', '지금 단계: 검증 중'))
  const full = output(postEdit(patchFor(`${PLAN_REL}/status.md`)))
  assert.equal(full.hookEventName, 'PostToolUse')
  assert.match(full.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  assert.ok(full.additionalContext.includes('지금 단계: 검증 중'))
  assert.equal(postEdit(patchFor('src/other.js')).stdout, '', 'patch touching another file prints nothing')
  // Remaining candidate shapes resolve the same way.
  fs.writeFileSync(injectAbs, `${fs.readFileSync(injectAbs, 'utf8')}\n추가 줄이다.\n`)
  const added = output(postEdit({ command: ['apply_patch', `*** Begin Patch\n*** Add File: ${PLAN_REL}/inject.md\n@@\n+추가 줄이다.\n*** End Patch`] }))
  assert.match(added.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 읽을 곳\n/)
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('지금 단계: 검증 중', '지금 단계: 마무리 중'))
  const moved = output(postEdit({ output: [`*** Begin Patch\n*** Move to: ${PLAN_REL}/status.md\n*** End Patch`] }))
  assert.match(moved.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  fs.writeFileSync(injectAbs, `${fs.readFileSync(injectAbs, 'utf8')}\n둘째 추가 줄이다.\n`)
  const viaPath = output(postEdit({ path: injectAbs }))
  assert.match(viaPath.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 읽을 곳\n/)
  assert.equal(postEdit({ notebook_path: path.join(repo.root, 'notebooks/other.ipynb') }).stdout, '', 'unrelated notebook prints nothing')
  // Codex hands apply_patch the patch as one string in tool_input.command; the plan edit must still be an edit
  fs.writeFileSync(statusPath, fs.readFileSync(statusPath, 'utf8').replace('지금 단계: 마무리 중', '지금 단계: 병합 중'))
  const asString = output(postEdit({ command: `*** Begin Patch\n*** Update File: ${PLAN_REL}/status.md\n@@\n-지금 단계: 마무리 중\n+지금 단계: 병합 중\n*** End Patch` }))
  assert.match(asString.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 지금\n/)
  assert.ok(asString.additionalContext.includes('단계가 바뀌었다'))
  fs.writeFileSync(injectAbs, `${fs.readFileSync(injectAbs, 'utf8')}\n셋째 추가 줄이다.\n`)
  const viaShell = output(hook(repo, 'post-edit', { ...base, tool_name: 'Bash', tool_input: { command: `apply_patch <<'EOF'\n*** Begin Patch\n*** Update File: ${PLAN_REL}/inject.md\n@@\n+셋째 추가 줄이다.\n*** End Patch\nEOF` } }))
  assert.match(viaShell.additionalContext, /^WORK_CONTEXT update · 바뀐 칸: 읽을 곳\n/)
})

test('e) hooks: PostToolUse runs after every tool on both hosts, the Codex limit is raised, and Claude gets no Codex-only field', t => {
  const hooksDir = path.resolve(__dirname, '../hooks')
  const claude = JSON.parse(fs.readFileSync(path.join(hooksDir, 'hooks.json'), 'utf8'))
  const codex = JSON.parse(fs.readFileSync(path.join(hooksDir, 'codex.json'), 'utf8'))
  // no matcher: every tool, so findings reach a session that runs long without user input
  for (const file of [claude, codex]) assert.ok(file.hooks.PostToolUse.every((group) => !('matcher' in group)))
  const handlers = (file) => Object.values(file.hooks).flatMap((groups) => groups.flatMap((group) => group.hooks))
  for (const handler of handlers(claude)) assert.ok(!('additionalContextLimit' in handler), `Claude Code has no such field: ${handler.command}`)
  for (const handler of handlers(codex)) assert.ok(handler.additionalContextLimit >= 10000, `Codex spills past 2,500 tokens unless raised: ${handler.command}`)
  // Claude Code alone splits the memory index into a hook of its own (each hook string has its own ceiling there)
  // the work-context commands (the pattern-kill guard, the pre-edit close guard and the pre-dispatch 방향 guard are Claude
  // Code PreToolUse hooks; Codex and Muse cannot deny, so post-edit warns after the edit or the launch instead)
  const shared = handlers(claude).map((h) => h.command).filter((command) => command.includes('work-context.cjs') && !/ ((session-start|turn)-memory|pre-edit|pre-dispatch)$/.test(command)).map((command) => command.replace(/ --split-memory/, '').replace(/ --host \w+$/, ''))
  assert.deepEqual(handlers(codex).map((h) => h.command.replace(/ --host \w+$/, '')), shared, 'same full-text commands on both hosts')
  // Muse runs the same three modes through its adapter, one thin entry per event
  const muse = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../.muse-plugin/plugin.json'), 'utf8'))
  assert.deepEqual(muse.capabilities.hooks.map((h) => h.id), shared.map((command) => command.replace(/^.*work-context\.cjs" /, '')))
  // what Codex sends for a shell call: tool_name Bash, the command as one string
  const repo = makeRepo(t)
  const session_id = sid('e-shell')
  const shell = (tool_input) => hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input })
  assert.equal(output(shell({ command: 'git push origin main' })).additionalContext, `WORK_CONTEXT checkpoint · git push 직후 — 점검 질문에 한 줄로 답했는가(status.md 머리 점검 줄·PR 본문). status.md 머리의 지금 단계·다음 한 가지가 지금과 맞는가\n${CHECKLIST}`)
  assert.equal(shell({ command: 'git status' }).stdout, '')
  assert.equal(shell({}).stdout, '', 'a call without a command is not a checkpoint')
  const patch = { command: '*** Begin Patch\n*** Update File: src/a.js\n@@\n+git push\n*** End Patch' }
  assert.equal(hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name: 'apply_patch', tool_input: patch }).stdout, '', 'a patch that mentions git push is an edit, not a command')
})

test('f) muse post-edit hook carries the checkpoint reminder inside its envelope', t => {
  const repo = makeRepo(t)
  const out = output(hookMuse('post-edit', { sessionID: sid('muse-f'), workspacePaths: [repo.root], hook_event_name: 'PostToolUse', tool_name: 'bash', tool_input: { command: 'git push' } }, museEnv(t, repo)))
  assert.equal(out.hookEventName, 'PostToolUse')
  assert.ok(out.additionalContext.startsWith('WORK_CONTEXT checkpoint · git push 직후'))
  assert.ok(out.additionalContext.endsWith(CHECKLIST))
})

test('d) codex and muse manifests parse with the claude plugin name and version', () => {
  const dir = path.resolve(__dirname, '..')
  const claude = JSON.parse(fs.readFileSync(path.join(dir, '.claude-plugin/plugin.json'), 'utf8'))
  const codex = JSON.parse(fs.readFileSync(path.join(dir, '.codex-plugin/plugin.json'), 'utf8'))
  const muse = JSON.parse(fs.readFileSync(path.join(dir, '.muse-plugin/plugin.json'), 'utf8'))
  for (const manifest of [codex, muse]) {
    assert.equal(manifest.name, 'work-context')
    assert.equal(manifest.version, claude.version)
  }
  assert.equal(codex.skills, './skills/')
  assert.equal(codex.hooks, './hooks/codex.json')
  // every file that carries the release number moves together
  const market = JSON.parse(fs.readFileSync(path.join(dir, '../../.claude-plugin/marketplace.json'), 'utf8'))
  assert.equal(market.plugins.find((plugin) => plugin.name === 'work-context').version, claude.version)
  assert.match(fs.readFileSync(path.join(dir, 'skills/work-context/SKILL.md'), 'utf8'), new RegExp(`^  version: "${claude.version.replace(/\./g, '\\.')}"$`, 'm'))
  assert.deepEqual(muse.capabilities.hooks.map((h) => [h.event, h.id, h.timeoutMs]), [
    ['SessionStart', 'session-start', 30000],
    ['UserPromptSubmit', 'turn', 15000],
    ['PostToolUse', 'post-edit', 15000],
  ])
  for (const h of muse.capabilities.hooks) assert.deepEqual(h.command, ['node', `hooks/muse-${h.id}.cjs`])
  assert.deepEqual(muse.capabilities.skills, [
    { id: 'work-context', path: 'skills/work-context/SKILL.md', enabledDefault: true },
    { id: 'memory-upkeep', path: 'skills/memory-upkeep/SKILL.md', enabledDefault: true },
  ])
})
