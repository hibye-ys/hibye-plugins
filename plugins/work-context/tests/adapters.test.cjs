'use strict'
// Muse hook normalization, Codex apply_patch input, and the manifests and hook files of the three hosts.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { MUSE_HOOK, PLAN_REL, NOW, DIRECTIONS, sid, makeRepo, start, turn, tool } = require('./helpers.cjs')

// Muse never sets CLAUDE_PLUGIN_DATA: its records go to the XDG cache.
function hookMuse(repo, mode, input) {
  const env = { ...repo.env, XDG_CACHE_HOME: path.join(repo.base, 'cache') }
  delete env.CLAUDE_PLUGIN_DATA
  const result = spawnSync(process.execPath, [MUSE_HOOK, mode], { input: JSON.stringify({ workspacePaths: [repo.root], ...input }), encoding: 'utf8', env })
  assert.equal(result.status, 0, `muse mode ${mode} exited ${result.status}: ${result.stderr}`)
  return result.stdout
}
const output = (stdout) => JSON.parse(stdout).hookSpecificOutput

test('muse: sessionID and workspacePaths are understood, and the text is the one Claude gets', t => {
  const repo = makeRepo(t)
  const sessionID = sid('muse-a')
  const out = output(hookMuse(repo, 'session-start', { sessionID, hook_event_name: 'SessionStart', source: 'startup' }))
  assert.equal(out.hookEventName, 'SessionStart')
  assert.ok(out.additionalContext.includes(NOW))
  assert.equal(out.additionalContext, start(repo, sid('claude-a')))
  assert.equal(hookMuse(repo, 'turn', { sessionID, hook_event_name: 'UserPromptSubmit' }), '')
  assert.equal(hookMuse(repo, 'post-edit', { sessionID, tool_name: 'bash', tool_input: { command: 'git push' } }), '')
})

test('muse: a launch without the 방향 lines is warned about after it ran', t => {
  const repo = makeRepo(t, { directions: DIRECTIONS })
  const out = output(hookMuse(repo, 'post-edit', { sessionID: sid('muse-f'), tool_name: 'bash', tool_input: { command: 'orca orchestration worker-start --spec "x"' } }))
  assert.equal(out.hookEventName, 'PostToolUse')
  assert.match(out.additionalContext, /^WORK_CONTEXT_WARN: 띄운 일꾼의 지시서에 방향 2줄이 없다/)
})

test('codex: an apply_patch edit of a plan file, in any shape it comes in, is this session\'s own', t => {
  const repo = makeRepo(t)
  const session_id = sid('patch')
  start(repo, session_id)
  const patch = `*** Begin Patch\n*** Update File: ${PLAN_REL}/plan.md\n@@\n+x\n*** End Patch`
  for (const tool_input of [{ command: ['apply_patch', patch] }, { command: patch }, { input: patch }, { command: `apply_patch <<'EOF'\n${patch}\nEOF` }]) {
    fs.appendFileSync(path.join(repo.dir, 'plan.md'), '\nx\n')
    assert.equal(tool(repo, session_id, 'apply_patch', tool_input), '')
    assert.equal(turn(repo, session_id), '', JSON.stringify(tool_input))
  }
})

test('hooks: one start hook and one turn hook per host, no matcher after tools, the Codex limit raised, no Codex-only field on Claude', () => {
  const read = (rel) => JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8'))
  const claude = read('hooks/hooks.json')
  const codex = read('hooks/codex.json')
  const handlers = (file) => Object.values(file.hooks).flatMap((groups) => groups.flatMap((group) => group.hooks))
  const commands = (file, host) => handlers(file).map((h) => h.command).filter((command) => command.includes('work-context.cjs')).map((command) => command.replace(/^.*work-context\.cjs" /, '').replace(` --host ${host}`, ''))
  assert.deepEqual(commands(claude, 'claude'), ['session-start', 'turn', 'pre-dispatch', 'pre-edit', 'post-edit'])
  assert.deepEqual(commands(codex, 'codex'), ['session-start', 'turn', 'post-edit'], 'Codex and Muse cannot deny: they are warned after the call')
  assert.deepEqual(read('.muse-plugin/plugin.json').capabilities.hooks.map((h) => h.id), commands(codex, 'codex'))
  for (const file of [claude, codex]) {
    assert.equal(file.hooks.SessionStart[0].matcher, 'startup|resume|clear|compact')
    assert.ok(file.hooks.PostToolUse.every((group) => !('matcher' in group)), 'findings reach a session that runs long without user input')
  }
  for (const handler of handlers(claude)) assert.ok(!('additionalContextLimit' in handler), handler.command)
  for (const handler of handlers(codex)) assert.ok(handler.additionalContextLimit >= 10000, handler.command)
})

test('manifests: codex and muse parse with the claude plugin name and version', () => {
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
