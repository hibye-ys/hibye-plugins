import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = resolve(dirname(fileURLToPath(import.meta.url)), '../scripts/base-fail.mjs')

const CONFIG = { runTests: 'node --test {files}', tests: ['test/**/*.test.js'] }

const BUGGY = "exports.add = (a, b) => a - b\n"
const FIXED = "exports.add = (a, b) => a + b\n"
const FAILING_BEFORE = "const test = require('node:test')\nconst assert = require('node:assert')\nconst { add } = require('../src/add.js')\ntest('add', () => assert.equal(add(1, 2), 3))\n"
const PASSING_ALWAYS = "const test = require('node:test')\nconst assert = require('node:assert')\nconst { add } = require('../src/add.js')\ntest('add zero', () => assert.equal(add(0, 0), 0))\n"
const FAILING_ALWAYS = "const test = require('node:test')\ntest('never', () => { throw new Error('nope') })\n"

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commit(root, message, files) {
  for (const [name, body] of Object.entries(files)) {
    const full = join(root, name)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, body)
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', message)
}

function makeRepo(t, { config = CONFIG, base = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'base-fail-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  git(root, 'init', '-q', '-b', 'main')
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  git(root, 'config', 'user.name', 'Fixture')
  const files = { 'src/add.js': BUGGY, 'test/keep.test.js': PASSING_ALWAYS, ...base }
  if (config) files['.verification-setup.json'] = JSON.stringify(config)
  commit(root, 'init', files)
  git(root, 'checkout', '-q', '-b', 'work')
  return root
}

function runScript(root, args = []) {
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const result = spawnSync('node', [SCRIPT, '--repo', root, '--base', 'main', ...args], { encoding: 'utf8', env })
  return { code: result.status, out: result.stdout, err: result.stderr }
}

function parseJson(result) {
  return JSON.parse(result.out)
}

function worktrees(root) {
  return git(root, 'worktree', 'list', '--porcelain').split('\n').filter((l) => l.startsWith('worktree '))
}

test('버그를 고치고 고치기 전에 실패하는 새 시험을 더하면 끝 0', (t) => {
  const root = makeRepo(t)
  commit(root, 'fix add', { 'src/add.js': FIXED, 'test/add.test.js': FAILING_BEFORE })
  const result = runScript(root)
  assert.equal(result.code, 0, result.out + result.err)
  assert.match(result.out, /좋음.*test\/add\.test\.js/)
  const json = parseJson(runScript(root, ['--json']))
  assert.equal(json.base, git(root, 'rev-parse', 'main'))
  assert.deepEqual(json.files.map((f) => [f.path, f.result]), [['test/add.test.js', 'fail-at-base']])
})

test('기준에서도 통과하는 새 시험이면 끝 1', (t) => {
  const root = makeRepo(t)
  commit(root, 'add test', { 'test/zero.test.js': PASSING_ALWAYS })
  const result = runScript(root)
  assert.equal(result.code, 1, result.out + result.err)
  assert.match(result.out, /기준에서도 통과.*test\/zero\.test\.js/)
})

test('Base-Pass 줄이 있으면 면제하고 끝 0', (t) => {
  const root = makeRepo(t)
  git(root, 'checkout', '-q', 'work')
  const body = join(root, 'test/zero.test.js')
  writeFileSync(body, PASSING_ALWAYS)
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'fill missing test', '-m', 'Base-Pass: test/zero.test.js 이미 맞던 동작에 처음 붙인 시험')
  const result = runScript(root)
  assert.equal(result.code, 0, result.out + result.err)
  assert.match(result.out, /면제.*test\/zero\.test\.js.*이미 맞던 동작/)
  const json = parseJson(runScript(root, ['--json']))
  assert.equal(json.files[0].result, 'exempt')
  assert.match(json.files[0].reason, /처음 붙인/)
})

test('Base-Pass all 은 모든 대상을 면제하고, 까닭 없는 줄은 무시한다', (t) => {
  const root = makeRepo(t)
  commit(root, 'tests', { 'test/a.test.js': PASSING_ALWAYS, 'test/b.test.js': PASSING_ALWAYS })
  git(root, 'commit', '-q', '--amend', '-m', 'tests', '-m', 'Base-Pass: all 처음 붙인 시험들')
  assert.equal(runScript(root).code, 0)
  git(root, 'commit', '-q', '--amend', '-m', 'tests', '-m', 'Base-Pass: all')
  const result = runScript(root)
  assert.equal(result.code, 1, result.out + result.err)
  assert.match(result.err, /까닭이 없어/)
})

test('시험 파일 이름만 바꾸면 대상이 아니다', (t) => {
  const root = makeRepo(t)
  git(root, 'mv', 'test/keep.test.js', 'test/renamed.test.js')
  git(root, 'commit', '-q', '-m', 'rename test')
  const result = runScript(root)
  assert.equal(result.code, 0)
  assert.match(result.out, /바뀐 시험 없음/)
})

test('지운 시험과 시험이 아닌 파일은 대상이 아니다', (t) => {
  const root = makeRepo(t)
  git(root, 'rm', '-q', 'test/keep.test.js')
  writeFileSync(join(root, 'src/add.js'), FIXED)
  git(root, 'commit', '-q', '-am', 'drop test, fix')
  const result = runScript(root)
  assert.equal(result.code, 0)
  assert.match(result.out, /바뀐 시험 없음/)
})

test('추적 안 된 새 시험 파일도 대상이다', (t) => {
  const root = makeRepo(t)
  writeFileSync(join(root, 'src/add.js'), FIXED)
  writeFileSync(join(root, 'test/add.test.js'), FAILING_BEFORE)
  const json = parseJson(runScript(root, ['--json']))
  assert.deepEqual(json.files.map((f) => [f.path, f.result]), [['test/add.test.js', 'fail-at-base']])
})

test('고친 시험도 대상이고 기준 내용이 아니라 지금 내용을 돌린다', (t) => {
  const root = makeRepo(t)
  commit(root, 'fix add and extend test', { 'src/add.js': FIXED, 'test/keep.test.js': FAILING_BEFORE })
  const json = parseJson(runScript(root, ['--json']))
  assert.deepEqual(json.files.map((f) => [f.path, f.result]), [['test/keep.test.js', 'fail-at-base']])
})

const NEEDS_DEP = "const test = require('node:test')\nconst assert = require('node:assert')\nconst dep = require('depx')\nconst { add } = require('../src/add.js')\ntest('add with dep', () => assert.equal(add(1, 2) + dep, 3 + dep))\n"

const KEEP_WITH_DEP = PASSING_ALWAYS.replace("const { add }", "require('depx')\nconst { add }")

function withDependency(t, base) {
  const root = makeRepo(t, { base: { '.gitignore': 'node_modules\n', 'test/keep.test.js': KEEP_WITH_DEP, ...base } })
  mkdirSync(join(root, 'node_modules', 'depx'), { recursive: true })
  writeFileSync(join(root, 'node_modules', 'depx', 'index.js'), 'module.exports = 0\n')
  return root
}

test('준비가 안 된 기준 판에서는 대조가 실패해 판단 못 함이고 끝 2', (t) => {
  const root = withDependency(t)
  commit(root, 'fix add', { 'src/add.js': FIXED, 'test/add.test.js': NEEDS_DEP })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 2, result.out + result.err)
  const file = parseJson(result).files[0]
  assert.equal(file.result, 'cannot-judge')
  assert.match(file.reason, /^기준 판을 돌리지 못함: .*(Error|✖|not ok)/)
  const text = runScript(root)
  assert.match(text.out, /\[판단 못 함\] test\/add\.test\.js/)
  assert.match(text.out, /판단 못 함 1\n$/)
  assert.equal(worktrees(root).length, 1)
})

test('baseSetup 으로 기준 판이 준비되면 같은 변경이 좋음이고 대조 파일을 적는다', (t) => {
  const root = withDependency(t)
  git(root, 'checkout', '-q', 'main')
  writeFileSync(join(root, '.verification-setup.json'), JSON.stringify({ ...CONFIG, baseSetup: 'mkdir -p node_modules/depx && echo "module.exports = 0" > node_modules/depx/index.js' }))
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'setup')
  git(root, 'checkout', '-q', 'work')
  git(root, 'rebase', '-q', 'main')
  commit(root, 'fix add', { 'src/add.js': FIXED, 'test/add.test.js': NEEDS_DEP })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 0, result.out + result.err)
  const file = parseJson(result).files[0]
  assert.equal(file.result, 'fail-at-base')
  assert.equal(file.control, 'test/keep.test.js')
})

test('기준에 있던 파일은 기준 내용 그대로 대조하고, 대조가 통과하면 새 내용의 실패를 좋음으로 센다', (t) => {
  const root = makeRepo(t)
  commit(root, 'fix add and extend test', { 'src/add.js': FIXED, 'test/keep.test.js': FAILING_BEFORE })
  const file = parseJson(runScript(root, ['--json'])).files[0]
  assert.equal(file.result, 'fail-at-base')
  assert.equal(file.control, 'test/keep.test.js')
})

test('기준에 있던 파일이 기준 내용에서 이미 실패하면 판단 못 함이고 끝 2', (t) => {
  const root = makeRepo(t, { base: { 'test/broken.test.js': FAILING_ALWAYS } })
  commit(root, 'fix add and rewrite broken test', { 'src/add.js': FIXED, 'test/broken.test.js': FAILING_BEFORE })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 2, result.out + result.err)
  const file = parseJson(result).files[0]
  assert.equal(file.result, 'cannot-judge')
  assert.match(file.reason, /^기준 판을 돌리지 못함: /)
})

test('새 파일의 대조는 같은 패키지 폴더의 바뀌지 않은 시험을 먼저 고르고 한 번만 돌린다', (t) => {
  const config = { runTests: 'node --test {files}', tests: ['pkgs/*/test/**/*.test.js'] }
  const mk = (pkg) => ({ ['pkgs/' + pkg + '/src/add.js']: BUGGY, ['pkgs/' + pkg + '/test/keep.test.js']: PASSING_ALWAYS.replace('../src', '../src') })
  const root = makeRepo(t, { config, base: { ...mk('a'), ...mk('b') } })
  commit(root, 'fix b', {
    'pkgs/b/src/add.js': FIXED,
    'pkgs/b/test/one.test.js': FAILING_BEFORE,
    'pkgs/b/test/two.test.js': FAILING_BEFORE,
  })
  const json = parseJson(runScript(root, ['--json']))
  assert.deepEqual(json.files.map((f) => [f.path, f.result, f.control]), [
    ['pkgs/b/test/one.test.js', 'fail-at-base', 'pkgs/b/test/keep.test.js'],
    ['pkgs/b/test/two.test.js', 'fail-at-base', 'pkgs/b/test/keep.test.js'],
  ])
})

test('대조할 시험이 없으면 판단 못 함이고 좋음으로 세지 않는다', (t) => {
  const config = { runTests: 'node --test {files}', tests: ['spec/**/*.test.js'] }
  const root = makeRepo(t, { config })
  commit(root, 'fix add', { 'src/add.js': FIXED, 'spec/add.test.js': FAILING_BEFORE.replace('../src', '../src') })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 2, result.out + result.err)
  const file = parseJson(result).files[0]
  assert.equal(file.result, 'cannot-judge')
  assert.equal(file.reason, '대조할 시험 없음 — 판단 못 함')
})

test('시험 둘 중 하나만 기준에서 통과하면 그 하나만 적힌다', (t) => {
  const root = makeRepo(t)
  commit(root, 'fix add', { 'src/add.js': FIXED, 'test/add.test.js': FAILING_BEFORE, 'test/zero.test.js': PASSING_ALWAYS })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 1)
  const byPath = Object.fromEntries(parseJson(result).files.map((f) => [f.path, f.result]))
  assert.deepEqual(byPath, { 'test/add.test.js': 'fail-at-base', 'test/zero.test.js': 'pass-at-base' })
})

test('좋음의 까닭은 시험 출력의 마지막 줄이 아니라 실패를 알리는 첫 줄이다', (t) => {
  const root = makeRepo(t)
  const objectDiff = "const test = require('node:test')\nconst assert = require('node:assert')\nconst { add } = require('../src/add.js')\ntest('object', () => assert.deepEqual({ sum: add(1, 2), extra: [1, 2] }, { sum: 3, extra: [1, 2] }))\n"
  commit(root, 'fix add', { 'src/add.js': FIXED, 'test/object.test.js': objectDiff })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 0, result.out + result.err)
  const file = parseJson(result).files.find((f) => f.path === 'test/object.test.js')
  assert.equal(file.result, 'fail-at-base')
  assert.match(file.reason, /^기준에서 실패: (✖|not ok|.*AssertionError)/)
  assert.doesNotMatch(file.reason, /[}\]]$/)
})

test('지금 판에서 실패하는 시험은 지금 판에서 실패로 적고 끝 1', (t) => {
  const root = makeRepo(t)
  commit(root, 'broken', { 'test/never.test.js': FAILING_ALWAYS })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 1)
  assert.equal(parseJson(result).files[0].result, 'fail-now')
})

test('실행 뒤 임시 worktree 가 남지 않는다 (성공·실패 모두)', (t) => {
  const root = makeRepo(t)
  commit(root, 'tests', { 'src/add.js': FIXED, 'test/add.test.js': FAILING_BEFORE, 'test/never.test.js': FAILING_ALWAYS })
  const before = worktrees(root)
  assert.equal(runScript(root).code, 1)
  assert.deepEqual(worktrees(root), before)
  assert.equal(before.length, 1)
})

test('시험 파일 하나를 돌린 뒤 임시 판이 되돌려져 다른 대상이 섞이지 않는다', (t) => {
  const root = makeRepo(t)
  const needsOther = "const test = require('node:test')\nconst assert = require('node:assert')\nconst fs = require('node:fs')\ntest('isolated', () => assert.equal(fs.existsSync(__dirname + '/a.test.js'), true))\n"
  const trivial = "const test = require('node:test')\ntest('trivial', () => {})\n"
  commit(root, 'two tests', { 'test/a.test.js': trivial, 'test/b.test.js': needsOther })
  const byPath = Object.fromEntries(parseJson(runScript(root, ['--json'])).files.map((f) => [f.path, f.result]))
  assert.equal(byPath['test/a.test.js'], 'pass-at-base')
  assert.equal(byPath['test/b.test.js'], 'fail-at-base')
})

test('baseSetup 이 만든 파일은 시험 사이에 지워지지 않는다', (t) => {
  const config = { ...CONFIG, baseSetup: 'mkdir deps && echo ready > deps/marker' }
  const root = makeRepo(t, { config })
  const needsDeps = "const test = require('node:test')\nconst assert = require('node:assert')\nconst fs = require('node:fs')\ntest('deps', () => assert.ok(fs.existsSync(__dirname + '/../deps/marker')))\n"
  commit(root, 'tests', { 'test/one.test.js': needsDeps, 'test/two.test.js': needsDeps })
  mkdirSync(join(root, 'deps'))
  writeFileSync(join(root, 'deps/marker'), 'ready\n')
  const json = parseJson(runScript(root, ['--json']))
  assert.deepEqual(json.files.map((f) => f.result), ['pass-at-base', 'pass-at-base'])
})

test('baseSetup 이 실패하면 준비 실패로 적고 끝 2', (t) => {
  const root = makeRepo(t, { config: { ...CONFIG, baseSetup: 'echo no-network >&2; exit 3' } })
  commit(root, 'tests', { 'test/zero.test.js': PASSING_ALWAYS })
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 2)
  const json = parseJson(result)
  assert.equal(json.files[0].result, 'setup-failed')
  assert.match(json.files[0].reason, /no-network/)
  assert.equal(worktrees(root).length, 1)
})

test('시간 한도를 넘기면 시간 초과로 적고 끝 1', (t) => {
  const root = makeRepo(t, { config: { ...CONFIG, baseTimeoutSec: 1 } })
  const slow = "const test = require('node:test')\ntest('slow', async () => { await new Promise((r) => setTimeout(r, 20000)) })\n"
  commit(root, 'slow', { 'test/slow.test.js': slow })
  const started = Date.now()
  const result = runScript(root, ['--json'])
  assert.equal(result.code, 1)
  assert.equal(parseJson(result).files[0].result, 'timeout')
  assert.ok(Date.now() - started < 15000)
  assert.equal(worktrees(root).length, 1)
})

test('runTests 칸이 없으면 끝 2', (t) => {
  const root = makeRepo(t, { config: { tests: CONFIG.tests } })
  commit(root, 'tests', { 'test/zero.test.js': PASSING_ALWAYS })
  const result = runScript(root)
  assert.equal(result.code, 2)
  assert.match(result.err, /runTests 칸 없음/)
})

test('프로젝트 파일이 없으면 끝 2', (t) => {
  const root = makeRepo(t, { config: null })
  const result = runScript(root)
  assert.equal(result.code, 2)
  assert.match(result.err, /프로젝트 파일 없음/)
})

test('--help 는 쓰는 법을 내고 끝 0', () => {
  const result = spawnSync('node', [SCRIPT, '--help'], { encoding: 'utf8' })
  assert.equal(result.status, 0)
  assert.match(result.stdout, /--repo/)
  assert.match(result.stdout, /Base-Pass/)
})

test('스크립트는 다른 파일을 import 하지 않고 node 내장만 쓴다', async () => {
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(SCRIPT, 'utf8')
  const specs = [...text.matchAll(/from '([^']+)'/g)].map((m) => m[1])
  assert.ok(specs.length > 0)
  assert.ok(specs.every((s) => s.startsWith('node:')), specs.join(','))
  assert.equal(existsSync(SCRIPT), true)
})
