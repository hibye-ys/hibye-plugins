import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLUGIN = resolve(HERE, '..')
const START = join(PLUGIN, 'hooks/session-start-tree.cjs')
const STOP = join(PLUGIN, 'hooks/stop-unverified.cjs')
const VERIFY = join(PLUGIN, 'scripts/verify.mjs')
const COMMIT_CHECK = join(PLUGIN, 'scripts/commit-check.mjs')

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.com',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.com',
}

const PROJECT = {
  verify: 'exit 0',
  docs: ['**/*.md', 'docs/**'],
  maps: 'testing/maps/',
  guarded: ['scripts/check-map.mjs', 'testing/maps/'],
  tests: ['packages/*/test/**/*.test.js'],
}

function git(root, ...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: GIT_ENV })
  assert.equal(result.status, 0, args.join(' ') + ': ' + result.stderr)
  return result.stdout
}

function put(root, rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

function makeRepo(project = PROJECT) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vs-stop-')))
  git(root, 'init', '-q')
  put(root, 'src/app.js', 'export const a = 1\n')
  put(root, 'README.md', '# notes\n')
  put(root, 'testing/maps/notes.md', '| 진입점 |\n')
  put(root, 'scripts/check-map.mjs', 'export {}\n')
  put(root, 'packages/api/test/notes.test.js', "import { a } from '../src/app.js'\ntest('x', () => a)\n")
  if (project !== null) put(root, '.verification-setup.json', JSON.stringify(project))
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'init')
  return root
}

function hook(script, root, payload = {}) {
  return spawnSync(process.execPath, [script], {
    input: JSON.stringify({ session_id: 's1', cwd: root, ...payload }),
    encoding: 'utf8',
  })
}

function startSession(root, id = 's1') {
  const result = hook(START, root, { session_id: id })
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout, '')
}

function stop(root, payload = {}) {
  const result = hook(STOP, root, payload)
  assert.equal(result.status, 0, result.stderr)
  return result
}

function blockedReason(result) {
  const out = JSON.parse(result.stdout)
  assert.equal(out.decision, 'block')
  return out.reason
}

function verify(root) {
  return spawnSync(process.execPath, [VERIFY], { cwd: root, encoding: 'utf8' })
}

function gitDir(root) {
  return git(root, 'rev-parse', '--absolute-git-dir').trim()
}

test('verify 칸이 없으면 Stop 은 아무것도 하지 않는다', () => {
  const root = makeRepo({ docs: ['**/*.md'] })
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.equal(stop(root).stdout, '')
})

test('프로젝트 파일이 없으면 Stop·SessionStart 모두 출력이 없다', () => {
  const root = makeRepo(null)
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.equal(stop(root).stdout, '')
  assert.equal(existsSync(join(gitDir(root), 'verification-setup')), false)
})

test('SessionStart 는 verify 가 있을 때만 세션 트리를 적는다', () => {
  const root = makeRepo()
  startSession(root)
  const saved = JSON.parse(readFileSync(join(gitDir(root), 'verification-setup/session-s1.json'), 'utf8'))
  assert.equal(saved.tree, git(root, 'rev-parse', 'HEAD^{tree}').trim())
  assert.equal(typeof saved.at, 'number')
  const bare = makeRepo({ docs: [] })
  startSession(bare)
  assert.equal(existsSync(join(gitDir(bare), 'verification-setup')), false)
})

test('세션 중 바뀐 것이 없으면 통과한다', () => {
  const root = makeRepo()
  startSession(root)
  assert.equal(stop(root).stdout, '')
})

test('세션 전에 바뀐 것은 이 세션 몫이 아니다', () => {
  const root = makeRepo()
  put(root, 'src/app.js', 'export const a = 2\n')
  startSession(root)
  assert.equal(stop(root).stdout, '')
})

test('코드 파일을 바꾸고 검증하지 않았으면 막는다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  put(root, 'src/new.js', 'export {}\n')
  const reason = blockedReason(stop(root))
  assert.match(reason, /src\/app\.js/)
  assert.match(reason, /src\/new\.js/)
  assert.ok(reason.includes(VERIFY), reason)
  assert.ok(reason.includes('exit 0'), reason)
})

test('막는 이유는 앞 5개만 보이고 나머지는 개수로 적는다', () => {
  const root = makeRepo()
  startSession(root)
  for (let i = 0; i < 8; i++) put(root, 'src/f' + i + '.js', 'export {}\n')
  assert.match(blockedReason(stop(root)), /외 3\./)
})

test('문서만 바꾸면 통과한다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'README.md', '# changed\n')
  put(root, 'docs/guide.txt', 'hello\n')
  assert.equal(stop(root).stdout, '')
})

test('지도만 바꿔도 막는다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'testing/maps/notes.md', '| 진입점 | 등급 |\n')
  assert.match(blockedReason(stop(root)), /testing\/maps\/notes\.md/)
})

test('verify.mjs 가 통과하면 Stop 도 통과한다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.ok(stop(root).stdout.includes('block'))
  const run = verify(root)
  assert.equal(run.status, 0, run.stderr)
  const saved = JSON.parse(readFileSync(join(gitDir(root), 'verification-setup/verified.json'), 'utf8'))
  assert.equal(typeof saved.tree, 'string')
  assert.equal(stop(root).stdout, '')
})

test('verify.mjs 가 실패하면 기록하지 않고 Stop 은 계속 막는다', () => {
  const root = makeRepo({ ...PROJECT, verify: 'exit 3' })
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  const run = verify(root)
  assert.equal(run.status, 3)
  assert.equal(existsSync(join(gitDir(root), 'verification-setup/verified.json')), false)
  assert.ok(stop(root).stdout.includes('block'))
})

test('검증 뒤에 다시 고치면 막는다, 문서만 고치면 통과한다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.equal(verify(root).status, 0)
  put(root, 'README.md', '# after\n')
  assert.equal(stop(root).stdout, '')
  put(root, 'src/app.js', 'export const a = 3\n')
  const reason = blockedReason(stop(root))
  assert.match(reason, /src\/app\.js/)
  assert.ok(!reason.includes('README.md'), reason)
})

test('같은 트리로 두 번째 Stop(stop_hook_active)은 막지 않고 표준 오류에 한 줄만 낸다', () => {
  const root = makeRepo()
  startSession(root)
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.ok(stop(root).stdout.includes('block'))
  assert.equal(existsSync(join(gitDir(root), 'verification-setup/blocked-s1.json')), true)
  const second = stop(root, { stop_hook_active: true })
  assert.equal(second.stdout, '')
  assert.equal(second.stderr.trim().split('\n').length, 1)
  put(root, 'src/app.js', 'export const a = 3\n')
  assert.ok(stop(root, { stop_hook_active: true }).stdout.includes('block'))
})

test('세션 파일이 없으면 HEAD 를 기준으로 본다', () => {
  const root = makeRepo()
  assert.equal(stop(root).stdout, '')
  put(root, 'src/app.js', 'export const a = 2\n')
  assert.match(blockedReason(stop(root)), /src\/app\.js/)
})

test('verify.mjs: 검증 중에 파일이 바뀌면 기록하지 않는다', () => {
  const root = makeRepo({ ...PROJECT, verify: 'echo more >> src/app.js' })
  const run = verify(root)
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /검증 중에 파일이 바뀌었다/)
  assert.equal(existsSync(join(gitDir(root), 'verification-setup/verified.json')), false)
})

test('verify.mjs: 프로젝트 파일이나 verify 칸이 없으면 끝 2', () => {
  const none = makeRepo(null)
  const first = verify(none)
  assert.equal(first.status, 2)
  assert.match(first.stderr, /프로젝트 파일 없음/)
  const noVerify = makeRepo({ docs: [] })
  assert.equal(verify(noVerify).status, 2)
})

test('verify.mjs --repo 로 다른 폴더의 저장소를 돌린다', () => {
  const root = makeRepo()
  const run = spawnSync(process.execPath, [VERIFY, '--repo', root], { cwd: tmpdir(), encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  assert.equal(existsSync(join(gitDir(root), 'verification-setup/verified.json')), true)
})

test('scripts 는 --help 로 쓰는 법을 낸다', () => {
  for (const script of [VERIFY, COMMIT_CHECK]) {
    const run = spawnSync(process.execPath, [script, '--help'], { encoding: 'utf8' })
    assert.equal(run.status, 0)
    assert.match(run.stdout, /사용:/)
  }
})

function commitCheck(root, message) {
  const file = join(root, '.git', 'MSG')
  writeFileSync(file, message)
  return spawnSync(process.execPath, [COMMIT_CHECK, file], { cwd: root, encoding: 'utf8' })
}

function stage(root, edits) {
  for (const [rel, text] of Object.entries(edits)) put(root, rel, text)
  git(root, 'add', '-A')
}

test('commit-check: 검사 장치와 시험을 같이 바꾸고 줄이 없으면 끝 1', () => {
  const root = makeRepo()
  stage(root, { 'scripts/check-map.mjs': 'export const loose = true\n', 'packages/api/test/more.test.js': "test('y', () => 1)\n" })
  const run = commitCheck(root, 'fix: 맞춘다\n')
  assert.equal(run.status, 1)
  assert.match(run.stderr, /scripts\/check-map\.mjs/)
  assert.match(run.stderr, /Guarded-Change: <까닭>/)
})

test('commit-check: Guarded-Change 줄이 있으면 끝 0', () => {
  const root = makeRepo()
  stage(root, { 'scripts/check-map.mjs': 'export const loose = true\n', 'packages/api/test/more.test.js': "test('y', () => 1)\n" })
  assert.equal(commitCheck(root, 'fix: 검사기 수정\n\nGuarded-Change: 표 머리 줄 해석 버그\n').status, 0)
})

test('commit-check: 검사 장치만 바꾸면 끝 0', () => {
  const root = makeRepo()
  stage(root, { 'scripts/check-map.mjs': 'export const loose = true\n' })
  assert.equal(commitCheck(root, 'fix: 검사기\n').status, 0)
})

test('commit-check: 지도와 시험이 같은 커밋이어도 검사 장치가 없으면 끝 0', () => {
  const root = makeRepo()
  stage(root, { 'testing/maps/notes.md': '| 진입점 | 등급 |\n', 'packages/api/test/more.test.js': "test('y', () => 1)\n" })
  assert.equal(commitCheck(root, 'test: 지도와 시험\n').status, 0)
})

test('commit-check: 프로젝트 파일이 없으면 끝 0', () => {
  const root = makeRepo(null)
  stage(root, { 'scripts/check-map.mjs': 'export const x = 1\n' })
  assert.equal(commitCheck(root, 'refactor: x\n').status, 0)
})

test('commit-check: refactor 에서 시험을 옮기기만 하면 끝 0', () => {
  const root = makeRepo()
  git(root, 'mv', 'packages/api/test/notes.test.js', 'packages/api/test/moved.test.js')
  assert.equal(commitCheck(root, 'refactor(api): 시험 위치 정리\n').status, 0)
})

test('commit-check: refactor 에서 시험 import 줄만 고치면 끝 0', () => {
  const root = makeRepo()
  stage(root, { 'packages/api/test/notes.test.js': "import { a } from '../src/renamed.js'\ntest('x', () => a)\n" })
  assert.equal(commitCheck(root, 'refactor: 모듈 이름 변경\n').status, 0)
})

test('commit-check: refactor 에서 시험 본문을 고치면 끝 1 과 파일:줄', () => {
  const root = makeRepo()
  stage(root, { 'packages/api/test/notes.test.js': "import { a } from '../src/app.js'\ntest('x', () => a + 1)\n" })
  const run = commitCheck(root, 'refactor: 정리\n')
  assert.equal(run.status, 1)
  assert.match(run.stderr, /packages\/api\/test\/notes\.test\.js:2/)
  assert.match(run.stderr, /동작이 바뀌었으면 refactor 가 아니다/)
})

test('commit-check: refactor 에서 시험을 더하거나 지우면 끝 1', () => {
  const added = makeRepo()
  stage(added, { 'packages/api/test/extra.test.js': "test('z', () => 1)\n" })
  const addRun = commitCheck(added, 'refactor: 정리\n')
  assert.equal(addRun.status, 1)
  assert.match(addRun.stderr, /extra\.test\.js \(더함\)/)
  const removed = makeRepo()
  git(removed, 'rm', '-q', 'packages/api/test/notes.test.js')
  const delRun = commitCheck(removed, 'refactor: 정리\n')
  assert.equal(delRun.status, 1)
  assert.match(delRun.stderr, /notes\.test\.js \(지움\)/)
})

test('commit-check: refactor 가 아니면 시험을 고쳐도 끝 0', () => {
  const root = makeRepo()
  stage(root, { 'packages/api/test/notes.test.js': "test('x', () => 5)\n", 'packages/api/test/extra.test.js': "test('z', () => 1)\n" })
  assert.equal(commitCheck(root, 'feat: 기능\n').status, 0)
})

test('commit-check: refactorSubject·importLine 을 프로젝트 파일로 바꾼다', () => {
  const root = makeRepo({ ...PROJECT, refactorSubject: '^cleanup:', importLine: '^\\s*use\\s' })
  stage(root, { 'packages/api/test/notes.test.js': "use thing\ntest('x', () => a)\n" })
  assert.equal(commitCheck(root, 'refactor: 정리\n').status, 0)
  const run = commitCheck(root, 'cleanup: 정리\n')
  assert.equal(run.status, 1)
  assert.match(run.stderr, /notes\.test\.js:1/)
})
