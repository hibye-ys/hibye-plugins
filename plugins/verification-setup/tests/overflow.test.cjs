'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync } = require('node:child_process')

const SCRIPT = path.resolve(__dirname, '../scripts/overflow.mjs')

const PICK = `import { execFileSync } from 'node:child_process'
const [base, head] = process.argv.slice(2)
const files = execFileSync('git', ['diff', '--name-only', base, head], { encoding: 'utf8' }).split('\\n').filter(Boolean)
if (files.includes('broken.js')) { process.stderr.write('boom\\nsecond line\\n'); process.exit(1) }
let out = []
let reason = ''
if (files.some((f) => f.startsWith('maps/'))) { out = ['a', 'b', 'c', 'd']; reason = 'map changed' }
else {
  if (files.includes('a.js')) out.push('a')
  if (files.includes('b.js')) out.push('b')
}
process.stdout.write(JSON.stringify(reason ? { units: out, reason } : out))
`

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function commitFiles(root, message, files) {
  for (const [name, body] of Object.entries(files)) {
    const full = path.join(root, name)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, body)
  }
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', message)
  return git(root, 'rev-parse', 'HEAD')
}

function makeRepo(t, { config = { selectRange: 'node scripts/pick.mjs {base} {head}' }, extra = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'overflow-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  git(root, 'init', '-q', '-b', 'main')
  git(root, 'config', 'user.email', 'fixture@example.invalid')
  git(root, 'config', 'user.name', 'Fixture')
  const first = { 'scripts/pick.mjs': PICK, 'a.js': 'a0\n', 'b.js': 'b0\n', 'README.md': 'doc0\n' }
  if (config) first['.verification-setup.json'] = JSON.stringify(config)
  commitFiles(root, 'init', first)
  commitFiles(root, 'docs only', { 'README.md': 'doc1\n' })
  commitFiles(root, 'a only', { 'a.js': 'a1\n' })
  commitFiles(root, 'b only', { 'b.js': 'b1\n' })
  commitFiles(root, 'map only', { 'maps/x.md': 'm1\n' })
  commitFiles(root, 'a and map', { 'a.js': 'a2\n', 'maps/x.md': 'm2\n' })
  if (extra) commitFiles(root, 'broken', { 'broken.js': 'x\n' })
  return root
}

function run(root, ...args) {
  return spawnSync(process.execPath, [SCRIPT, '--repo', root, ...args], { encoding: 'utf8' })
}

test('넘침을 세고 지도 파일이 가장 넓게 고르게 한다', (t) => {
  const root = makeRepo(t)
  const result = run(root, '--json')
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.equal(report.counted, 5)
  assert.equal(report.errors, 0)
  assert.equal(report.skipped, 1)
  assert.deepEqual(report.picked, { min: 0, median: 1, max: 4 })
  assert.equal(report.unitNames, 4)
  assert.equal(report.widened, 2)
  assert.equal(report.topCommits.length, 5)
  assert.deepEqual(report.topCommits.slice(0, 2).map((c) => [c.count, c.reason]), [[4, 'map changed'], [4, 'map changed']])
  assert.deepEqual(report.topCommits[0].files, ['a.js', 'maps/x.md'])
  assert.equal(report.topFiles[0].file, 'maps/x.md')
  assert.equal(report.topFiles[0].commits, 2)
  assert.equal(report.topFiles[0].mean, 4)
})

test('사람용 글에 주요 수가 나온다', (t) => {
  const root = makeRepo(t)
  const result = run(root, '--top', '2')
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /센 커밋 5 · 오류 0/)
  assert.match(result.stdout, /최대 4/)
  assert.match(result.stdout, /넓힌 커밋 2/)
  assert.match(result.stdout, /maps\/x\.md {2}2 {2}4/)
})

test('--commits 와 --range 로 대상을 좁힌다', (t) => {
  const root = makeRepo(t)
  const few = JSON.parse(run(root, '--commits', '2', '--json').stdout)
  assert.equal(few.counted, 2)
  const range = JSON.parse(run(root, '--range', 'HEAD~3..HEAD', '--commits', '1', '--json').stdout)
  assert.equal(range.counted, 3)
})

test('고르기 명령이 실패한 커밋은 오류 줄로 남기고 끝 1 을 낸다', (t) => {
  const root = makeRepo(t, { extra: true })
  const json = run(root, '--json')
  assert.equal(json.status, 1)
  const report = JSON.parse(json.stdout)
  assert.equal(report.counted, 5)
  assert.equal(report.errors, 1)
  assert.equal(report.errorLines[0].commit, git(root, 'rev-parse', '--short=7', 'HEAD'))
  assert.equal(report.errorLines[0].message, 'boom')
  const text = run(root)
  assert.equal(text.status, 1)
  assert.match(text.stdout, /오류 1/)
  assert.match(text.stdout, /boom/)
})

test('모든 커밋이 오류면 끝 2 를 낸다', (t) => {
  const root = makeRepo(t, { config: { selectRange: 'echo not-json {base} {head}' } })
  const result = run(root, '--json')
  assert.equal(result.status, 2)
  const report = JSON.parse(result.stdout)
  assert.equal(report.counted, 0)
  assert.equal(report.errors, 5)
})

test('selectRange 가 없으면 까닭 한 줄과 끝 2', (t) => {
  const root = makeRepo(t, { config: { select: 'node scripts/pick.mjs' } })
  const result = run(root)
  assert.equal(result.status, 2)
  assert.equal(result.stdout, '')
  assert.equal(result.stderr.trim().split('\n').length, 1)
  assert.match(result.stderr, /selectRange/)
})

test('프로젝트 파일이 없으면 끝 2', (t) => {
  const root = makeRepo(t, { config: null })
  const result = run(root)
  assert.equal(result.status, 2)
  assert.equal(result.stderr.trim().split('\n').length, 1)
})
