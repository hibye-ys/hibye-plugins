'use strict'
// Shared by the test files here: a throwaway git repository with a plan folder in one of its shapes, a memory
// index and an operating-decision folder, and the hook commands run the way a host runs them.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync } = require('node:child_process')

const SCRIPT = path.resolve(__dirname, '../scripts/work-context.cjs')
const MUSE_HOOK = path.resolve(__dirname, '../hooks/muse-hook.cjs')
const FIXTURES = path.resolve(__dirname, 'fixtures')
const SLUG = '2026-12-01-120000-fixture'
const PLAN_REL = `docs/plans/${SLUG}`
const CONFIG = { schema_version: 1, plans: { directory: 'docs/plans' }, memory: { directory: 'docs/memory', index: 'MEMORY.md' }, intent: { directory: 'intent' } }

const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const fixture = (name) => fs.readFileSync(path.join(FIXTURES, name), 'utf8')
const sid = (tag) => `wc-${process.pid}-${tag}`

const HEAD = ({ id = 'FIX-1', status = '진행', branch }) => `작업 id: ${id}\n맡은 쪽: claude\n상태: ${status}\n브랜치: ${branch}\n`
const TABLE = '| 번호 | 결과 | 합격 조건 | 선행 | 상태 |\n| --- | --- | --- | --- | --- |'
const NOW = '지금: T02 — 시험을 쓴다'
const ROWS = ['| T02 | 하는 일 | A2 | T01 | 진행 |', '| T03 | 다음 일 | A3 | T02 | 대기 |']
const DIRECTIONS = ['- 모듈 단위로 고른다 — "모듈 단위로" · 어기면: 파일마다 지도가 생긴다.', '- import 로 지도를 만들지 않는다 — "import 는 피하자" · 어기면: 지도 파일에 import 목록이 있다.']
const tasks = (now, rows) => `${now === null ? '' : `${now}\n`}## 과업\n\n끝난 과업: T01\n\n${TABLE}\n${rows.join('\n')}\n`
const PLAN = ({ id, status, branch = 'fixture-branch', now = NOW, rows = ROWS, directives = '- 푸시하지 않는다' } = {}) => `# 계획\n\n${HEAD({ id, status, branch })}\n개정: 1\n${now === null ? '' : `${now}\n`}\n## 지시\n\n${directives}\n\n${tasks(null, rows)}`
const SPEC = ({ directions = [] } = {}) => `# 스펙\n\n## 목표\n\n> 픽스처 목표 본문\n\n## 방향\n\n${directions.join('\n') || '- 없음'}\n\n## 결정\n\n- D1 settled: 픽스처 결정 본문\n`
const INJECT = ({ directions = [] } = {}) => `# 주입\n\n## 목표\n\n> 픽스처 목표 본문\n\n## 방향\n\n${directions.join('\n') || '- 없음'}\n\n## 지시\n\n- 푸시하지 않는다\n\n## 읽을 곳\n\n- [스펙](spec.md)\n`

// two: spec.md + plan.md. four: the head in status.md and inject.md beside them. old: a six-line head, no plan.md.
function writePlan(root, slug, { shape = 'two', branch = 'fixture-branch', id = 'FIX-1', status = '진행', directions = [] } = {}) {
  const dir = path.join(root, 'docs/plans', slug)
  fs.mkdirSync(dir, { recursive: true })
  const put = (name, text) => fs.writeFileSync(path.join(dir, name), text)
  if (shape === 'two') {
    put('plan.md', PLAN({ id, status, branch }))
    put('spec.md', SPEC({ directions }))
    return dir
  }
  put('inject.md', INJECT({ directions }))
  if (shape === 'four') {
    put('status.md', `# 진행\n\n${HEAD({ id, status, branch })}`)
    put('plan.md', `# 계획\n\n개정: 1\n\n${tasks(NOW, ROWS)}`)
    put('spec.md', '# 스펙\n')
  } else put('status.md', `# 진행\n\n작업 id: ${id}\n맡은 쪽: claude\n지금 단계: 구현 중\n다음 한 가지: 훅을 쓴다\n브랜치: ${branch}\n상태: ${status}\n`)
  return dir
}

function makeRepo(t, { branch = 'fixture-branch', config = CONFIG, plan = true, ...shape } = {}) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-test-'))
  t.after(() => fs.rmSync(base, { recursive: true, force: true }))
  const root = path.join(base, 'repo')
  fs.mkdirSync(root)
  git(root, 'init', '-q', '-b', branch)
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  git(root, 'config', 'user.name', 'Fixture')
  if (config) fs.writeFileSync(path.join(root, '.work-context.json'), JSON.stringify(config))
  if (plan) writePlan(root, SLUG, { branch, ...shape })
  fs.mkdirSync(path.join(root, 'docs/memory'), { recursive: true })
  for (const name of ['MEMORY.md', 'detail.md', 'other.md']) fs.writeFileSync(path.join(root, 'docs/memory', name), fixture(`memory/${name}`))
  fs.mkdirSync(path.join(root, 'intent'))
  fs.writeFileSync(path.join(root, 'intent/work.md'), fixture('intent/work.md'))
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: path.join(base, 'records') }
  delete env.WORK_CONTEXT_ROLE
  return { base, root, dir: path.join(root, PLAN_REL), env }
}

function hook(repo, args, input, extraEnv = {}) {
  const result = spawnSync(process.execPath, [SCRIPT, ...[].concat(args)], { input: JSON.stringify(input), encoding: 'utf8', env: { ...repo.env, ...extraEnv } })
  assert.equal(result.status, 0, `${args} exited ${result.status}: ${result.stderr}`)
  return result.stdout
}
const text = (stdout) => { assert.ok(stdout.length > 0, 'expected hook JSON on stdout'); return JSON.parse(stdout).hookSpecificOutput.additionalContext }
const start = (repo, session_id, { input = {}, env, args = [] } = {}) => text(hook(repo, ['session-start', ...args], { session_id, cwd: repo.root, hook_event_name: 'SessionStart', source: 'startup', ...input }, env))
const turn = (repo, session_id, env) => hook(repo, 'turn', { session_id, cwd: repo.root, hook_event_name: 'UserPromptSubmit' }, env)
const tool = (repo, session_id, tool_name = 'Read', tool_input = { file_path: path.join(repo.root, 'README.md') }, env) => hook(repo, 'post-edit', { session_id, cwd: repo.root, hook_event_name: 'PostToolUse', tool_name, tool_input }, env)
const stateDir = (repo) => path.join(git(repo.root, 'rev-parse', '--absolute-git-dir'), 'work-context')
const patchFile = (file, from, to) => {
  const before = fs.readFileSync(file, 'utf8')
  assert.ok(before.includes(from), `fixture lacks: ${from}`)
  fs.writeFileSync(file, before.replace(from, () => to))
}

module.exports = { SCRIPT, MUSE_HOOK, SLUG, PLAN_REL, CONFIG, TABLE, NOW, ROWS, DIRECTIONS, PLAN, SPEC, INJECT, git, fixture, sid, writePlan, makeRepo, hook, text, start, turn, tool, stateDir, patchFile }
