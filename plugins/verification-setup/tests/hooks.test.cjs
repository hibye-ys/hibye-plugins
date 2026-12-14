'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const GUARD = path.resolve(__dirname, '../hooks/full-run-guard.cjs')
const WARN = path.resolve(__dirname, '../hooks/guarded-edit-warn.cjs')

const PROJECT = {
  select: 'node scripts/pick.mjs --base origin/main',
  selectRange: 'node scripts/pick.mjs --base {base} --head {head} --json',
  fullRun: ['^pnpm( -w)? test$', '^pnpm( -r)? run test$', '^npx vitest run$', '^pytest$'],
  guarded: ['scripts/check-map.mjs', 'testing/select.json', 'testing/maps/'],
}

function makeRepo(project) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vs-hooks-')))
  const git = spawnSync('git', ['init', '-q'], { cwd: root, encoding: 'utf8' })
  assert.equal(git.status, 0, git.stderr)
  fs.mkdirSync(path.join(root, 'web'))
  if (project !== undefined) {
    const text = typeof project === 'string' ? project : JSON.stringify(project)
    fs.writeFileSync(path.join(root, '.verification-setup.json'), text)
  }
  return root
}

function run(script, payload) {
  return spawnSync(process.execPath, [script], { input: JSON.stringify(payload), encoding: 'utf8' })
}

function bash(root, command, cwd = root) {
  return run(GUARD, { tool_name: 'Bash', cwd, tool_input: { command } })
}

function edit(root, toolInput, toolName = 'Edit') {
  return run(WARN, { tool_name: toolName, cwd: root, tool_input: toolInput })
}

function denyReason(result) {
  assert.equal(result.status, 0, result.stderr)
  const out = JSON.parse(result.stdout).hookSpecificOutput
  assert.equal(out.hookEventName, 'PreToolUse')
  assert.equal(out.permissionDecision, 'deny')
  return out.permissionDecisionReason
}

function warning(result) {
  assert.equal(result.status, 0, result.stderr)
  const out = JSON.parse(result.stdout).hookSpecificOutput
  assert.equal(out.hookEventName, 'PostToolUse')
  return out.additionalContext
}

test('프로젝트 파일이 없으면 전체 실행도 허용한다', () => {
  const root = makeRepo()
  const result = bash(root, 'pnpm test')
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})

test('git 저장소 밖이면 아무것도 하지 않는다', () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vs-nogit-')))
  const result = bash(dir, 'pnpm test')
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})

test('전체 시험 실행은 거부하고 안내문에 고르기 명령과 맞은 조각을 넣는다', () => {
  const root = makeRepo(PROJECT)
  const reason = denyReason(bash(root, 'pnpm test'))
  assert.equal(
    reason,
    '`pnpm test` 은 이 프로젝트에서 전체 시험 실행이다. 바뀐 것과 이어진 시험만 돌린다: `node scripts/pick.mjs --base origin/main`. 전체가 꼭 필요하면 사용자에게 먼저 묻는다.',
  )
})

test('cd 뒤·변수 대입 뒤·여러 명령 사이의 전체 실행도 거부한다', () => {
  const root = makeRepo(PROJECT)
  const cases = {
    'cd web && pnpm test': 'pnpm test',
    'FOO=1 pnpm test': 'pnpm test',
    'FOO=1 BAR="a b" pnpm -r run test': 'pnpm -r run test',
    'pnpm lint && pytest': 'pytest',
    'pnpm lint; npx vitest run': 'npx vitest run',
    'echo start | pnpm -w test': 'pnpm -w test',
    'pnpm lint\npnpm test': 'pnpm test',
    'pnpm test 2>&1 | tail -20': 'pnpm test',
    'timeout 600 pnpm test': 'pnpm test',
    'env CI=1 pnpm test': 'pnpm test',
    'time pnpm test 2>&1': 'pnpm test',
    '  pytest  ': 'pytest',
  }
  for (const [command, piece] of Object.entries(cases)) {
    assert.ok(denyReason(bash(root, command)).startsWith('`' + piece + '` 은'), command)
  }
})

test('좁은 실행과 인용 안의 글은 허용한다', () => {
  const root = makeRepo(PROJECT)
  const commands = [
    'pnpm test -- src/a.test.ts',
    'pnpm test src/a.test.ts',
    'timeout 600 pnpm test -- src/a.test.ts',
    'pytest tests/test_a.py',
    'npx vitest run src/a.test.ts',
    'echo "pnpm test"',
    "echo 'a && pnpm test'",
    'cd web',
    'git commit -m "run pytest; then pnpm test"',
    'node scripts/pick.mjs --base origin/main',
  ]
  for (const command of commands) {
    const result = bash(root, command)
    assert.equal(result.status, 0, command)
    assert.equal(result.stdout, '', command)
  }
})

test('Bash 가 아니면 보지 않는다', () => {
  const root = makeRepo(PROJECT)
  const result = run(GUARD, { tool_name: 'Write', cwd: root, tool_input: { command: 'pnpm test' } })
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})

test('fullRun 이 비었으면 아무것도 내지 않는다', () => {
  const root = makeRepo({ ...PROJECT, fullRun: [] })
  const result = bash(root, 'pnpm test')
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})

test('하위 폴더에서 돌려도 저장소 루트의 프로젝트 파일을 쓴다', () => {
  const root = makeRepo(PROJECT)
  denyReason(bash(root, 'pnpm test', path.join(root, 'web')))
})

test('프로젝트 파일 JSON 이 깨지면 막지 않고 표준 오류에 한 줄만 쓴다', () => {
  const root = makeRepo('{ "fullRun": [')
  const guard = bash(root, 'pnpm test')
  assert.equal(guard.status, 0)
  assert.equal(guard.stdout, '')
  assert.equal(guard.stderr.trim().split('\n').length, 1)
  assert.match(guard.stderr, /\.verification-setup\.json/)
  const warn = edit(root, { file_path: path.join(root, 'scripts/check-map.mjs') })
  assert.equal(warn.status, 0)
  assert.equal(warn.stdout, '')
  assert.equal(warn.stderr.trim().split('\n').length, 1)
})

test('검사 장치 파일을 고치면 경고한다', () => {
  const root = makeRepo(PROJECT)
  const text = warning(edit(root, { file_path: path.join(root, 'scripts/check-map.mjs') }))
  assert.equal(
    text,
    '`scripts/check-map.mjs` 는 검사 장치다. 시험 수·예산·합격선을 맞추려고 고친 것이면 되돌리고 지도 줄에 까닭을 적는다. 이 일이 검사 장치 자체를 고치는 일이면 그대로 간다.',
  )
})

test('검사 장치 폴더 아래를 고치면 경고한다', () => {
  const root = makeRepo(PROJECT)
  assert.ok(warning(edit(root, { file_path: path.join(root, 'testing/maps/web/notes.md') }, 'Write')).startsWith('`testing/maps/web/notes.md` 는'))
  assert.ok(warning(edit(root, { notebook_path: path.join(root, 'testing/maps/a.ipynb') }, 'NotebookEdit')).startsWith('`testing/maps/a.ipynb` 는'))
  assert.ok(warning(edit(root, { file_path: 'testing/select.json' }, 'MultiEdit')).startsWith('`testing/select.json` 는'))
})

test('그 밖의 편집과 비슷한 이름은 아무것도 내지 않는다', () => {
  const root = makeRepo(PROJECT)
  const files = ['src/app.ts', 'testing/maps-old/a.md', 'testing/select.json.bak', 'scripts/check-map.mjs.orig', '../outside/testing/select.json']
  for (const file of files) {
    const result = edit(root, { file_path: path.join(root, file) })
    assert.equal(result.status, 0, file)
    assert.equal(result.stdout, '', file)
  }
})

test('Codex apply_patch 입력의 검사 장치 경로는 경고한다', () => {
  const root = makeRepo(PROJECT)
  const patch = ['*** Begin Patch', '*** Update File: src/app.ts', '@@', '-a', '+b', '*** Add File: testing/maps/new.md', '+x', '*** End Patch'].join('\n')
  const text = warning(edit(root, { command: patch }, 'apply_patch'))
  assert.ok(text.startsWith('`testing/maps/new.md` 는'))
  assert.ok(!text.includes('src/app.ts'))
  const plain = ['*** Begin Patch', '*** Update File: src/app.ts', '@@', '-a', '+b', '*** End Patch'].join('\n')
  const none = edit(root, { command: plain }, 'apply_patch')
  assert.equal(none.status, 0)
  assert.equal(none.stdout, '')
})

test('프로젝트 파일이 없으면 편집도 경고하지 않는다', () => {
  const root = makeRepo()
  const result = edit(root, { file_path: path.join(root, 'scripts/check-map.mjs') })
  assert.equal(result.status, 0)
  assert.equal(result.stdout, '')
})
