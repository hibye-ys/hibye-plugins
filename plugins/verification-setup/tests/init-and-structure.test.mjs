import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), '..')
const SCRIPTS = join(PLUGIN, 'scripts')
const EVALS = join(PLUGIN, 'skills', 'verification-setup', 'evals')
const GIT_IDENTITY = ['-c', 'user.name=tester', '-c', 'user.email=tester@example.com', '-c', 'commit.gpgsign=false']
const made = []

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'vs-init-structure-'))
  made.push(dir)
  return dir
}

test.after(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true })
})

function git(cwd, ...args) {
  const result = spawnSync('git', [...GIT_IDENTITY, ...args], { cwd, encoding: 'utf8' })
  assert.equal(result.status, 0, 'git ' + args.join(' ') + ': ' + result.stderr)
  return result.stdout
}

function example(name, { commit = false } = {}) {
  const dir = tempDir()
  cpSync(join(EVALS, name, 'files'), dir, { recursive: true })
  git(dir, 'init', '-q', '-b', 'main')
  if (commit) {
    git(dir, 'add', '-A')
    git(dir, 'commit', '-q', '-m', 'base')
  }
  return dir
}

function node(script, args, opts = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', ...opts })
  return { status: result.status, out: result.stdout, err: result.stderr }
}

function setConfig(dir, patch) {
  const file = join(dir, '.verification-setup.json')
  const config = JSON.parse(readFileSync(file, 'utf8'))
  writeFileSync(file, JSON.stringify({ ...config, ...patch }, null, 2) + '\n')
}

function snapshot(dir) {
  const out = {}
  const walk = (rel) => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      if (e.name === '.git') continue
      const next = rel === '' ? e.name : rel + '/' + e.name
      if (e.isDirectory()) walk(next)
      else out[next] = readFileSync(join(dir, next), 'utf8')
    }
  }
  walk('')
  return out
}

function fakePlugin({ withCommitCheck }) {
  const dir = tempDir()
  mkdirSync(join(dir, 'scripts'))
  mkdirSync(join(dir, '.claude-plugin'))
  for (const name of readdirSync(SCRIPTS)) if (name.endsWith('.mjs') && name !== 'commit-check.mjs') cpSync(join(SCRIPTS, name), join(dir, 'scripts', name))
  if (withCommitCheck) writeFileSync(join(dir, 'scripts', 'commit-check.mjs'), '#!/usr/bin/env node\nprocess.exit(0)\n')
  writeFileSync(join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'fake', version: '9.9.9' }))
  return join(dir, 'scripts', 'init.mjs')
}

const structure = (dir, ...extra) => node(join(SCRIPTS, 'structure-check.mjs'), ['--repo', dir, ...extra])
const structureJson = (dir) => JSON.parse(structure(dir, '--json').out)
const pickRange = (dir, base, head) => node(join(SCRIPTS, 'pick-range.mjs'), ['--repo', dir, '--base', base, '--head', head])

test('structure-check: 코드가 경로로 읽는 파일이 읽는 패키지 밖에 있으면 옮길 후보', () => {
  const dir = example('structure-move-misplaced-file')
  const result = structure(dir)
  assert.equal(result.status, 0)
  assert.match(result.out, /옮길 후보: packages\/api\/prompts\/persona\.md → agent \(읽는 곳: packages\/agent\/src\/index\.js:\d+\)/)
  const report = structureJson(dir)
  assert.equal(report.move.length, 1)
  assert.deepEqual([report.declare, report.split, report.undecided], [[], [], []])
})

test('structure-check: 여러 패키지가 쓰는 패키지는 쓰는 쪽별 파일 묶음으로 나눌 후보', () => {
  const dir = example('structure-split-package')
  const result = structure(dir)
  assert.equal(result.status, 0)
  assert.match(result.out, /나눌 후보: core → \[src\/auth\.js, src\/notes\.js\] 은 web 만, \[src\/export\.js\] 은 cli 만/)
  const report = structureJson(dir)
  assert.deepEqual(report.split, [
    {
      package: 'core',
      groups: [
        { files: ['src/auth.js', 'src/notes.js'], users: ['web'] },
        { files: ['src/export.js'], users: ['cli'] },
      ],
    },
  ])
  assert.deepEqual([report.move, report.declare, report.undecided], [[], [], []])
})

test('structure-check: import * 로 가져가면 나눌 후보를 내지 않고 판단 못 함', () => {
  const dir = example('structure-split-package')
  writeFileSync(join(dir, 'packages', 'web', 'src', 'index.js'), "import * as core from '@memo/core'\nexport const web = core\n")
  const report = structureJson(dir)
  assert.deepEqual(report.split, [])
  assert.equal(report.undecided.length, 1)
  assert.equal(report.undecided[0].package, 'core')
  assert.match(structure(dir).out, /판단 못 함: core/)
})

test('structure-check: inputs 에 적힌 파일은 후보가 아니고 적히지 않은 파일은 옮길 후보', () => {
  const dir = example('reuse-undeclared-input')
  setConfig(dir, { inputs: 'testing/inputs.json' })
  const report = structureJson(dir)
  assert.deepEqual(
    report.move.map((c) => [c.file, c.to]),
    [['config/limits.json', 'api']],
  )
  assert.deepEqual(report.declare, [])
  assert.ok(!structure(dir).out.includes('config/cli.json'))
})

test('structure-check: inputs 칸이 없으면 읽는 파일이 모두 후보', () => {
  const dir = example('reuse-undeclared-input')
  const report = structureJson(dir)
  assert.deepEqual(report.move.map((c) => c.file), ['config/cli.json', 'config/limits.json'])
})

test('structure-check: 패키지 둘이 읽는 패키지 밖 파일은 입력 선언 후보', () => {
  const dir = example('reuse-undeclared-input')
  setConfig(dir, { inputs: 'testing/inputs.json' })
  const cliSource = join(dir, 'packages', 'cli', 'src', 'index.js')
  writeFileSync(cliSource, readFileSync(cliSource, 'utf8') + "\nexport const limits = readFileSync(join(import.meta.dirname, '..', '..', '..', 'config', 'limits.json'), 'utf8')\n")
  const report = structureJson(dir)
  assert.deepEqual(report.move, [])
  assert.equal(report.declare.length, 1)
  assert.equal(report.declare[0].file, 'config/limits.json')
  assert.deepEqual(report.declare[0].packages, ['api', 'cli'])
  assert.match(structure(dir).out, /입력 선언 후보: config\/limits\.json → api, cli/)
})

test('structure-check: 후보가 없으면 빈 보고', () => {
  const dir = example('overflow-measure-first')
  const result = structure(dir)
  assert.equal(result.status, 0)
  assert.match(result.out, /후보 없음/)
  const report = structureJson(dir)
  assert.deepEqual([report.move, report.declare, report.split, report.undecided], [[], [], [], []])
})

test('structure-check: 프로젝트 파일이 없으면 끝 2', () => {
  const dir = example('structure-move-misplaced-file')
  rmSync(join(dir, '.verification-setup.json'))
  const result = structure(dir)
  assert.equal(result.status, 2)
  assert.match(result.err, /프로젝트 파일 없음/)
})

test('structure-check: --help 는 쓰는 법을 낸다', () => {
  const result = node(join(SCRIPTS, 'structure-check.mjs'), ['--help'])
  assert.equal(result.status, 0)
  assert.match(result.out, /사용: node structure-check\.mjs/)
})

test('init: 미리 보기는 아무것도 쓰지 않는다', () => {
  const dir = example('structure-move-misplaced-file')
  const before = snapshot(dir)
  const result = node(join(SCRIPTS, 'init.mjs'), ['--repo', dir])
  assert.equal(result.status, 0)
  assert.match(result.out, /미리 보기/)
  assert.match(result.out, /아직 정할 것/)
  assert.deepEqual(snapshot(dir), before)
  assert.ok(!existsSync(join(dir, '.verification-setup')))
})

test('init: --write 는 프로젝트 파일 초안·bin 복사본·VERSION·commit-msg 훅을 쓴다', () => {
  const dir = example('structure-move-misplaced-file')
  rmSync(join(dir, '.verification-setup.json'))
  const init = fakePlugin({ withCommitCheck: true })
  const result = node(init, ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  const config = JSON.parse(readFileSync(join(dir, '.verification-setup.json'), 'utf8'))
  assert.equal(config.select, 'pnpm --filter "...[origin/main]" test')
  assert.equal(config.selectRange, 'node .verification-setup/bin/pick-range.mjs --base {base} --head {head}')
  assert.ok(config.fullRun.some((re) => new RegExp(re).test('pnpm test')))
  assert.ok(!config.fullRun.some((re) => new RegExp(re).test('pnpm --filter "...[origin/main]" test')))
  assert.deepEqual(config.tests, ['**/*.test.*', '**/*.spec.*'])
  assert.equal(config.baseSetup, 'pnpm install --frozen-lockfile --offline')
  assert.deepEqual(config.guarded, ['.verification-setup.json', '.verification-setup/'])
  for (const key of ['maps', 'entrypoints', 'verify', 'runTests', 'budget']) assert.ok(!(key in config), key)
  for (const name of ['init.mjs', 'overflow.mjs', 'pick-range.mjs', 'structure-check.mjs', 'commit-check.mjs']) assert.ok(existsSync(join(dir, '.verification-setup', 'bin', name)), name)
  assert.equal(readFileSync(join(dir, '.verification-setup', 'bin', 'VERSION'), 'utf8'), '9.9.9\n')
  const hook = join(dir, '.git', 'hooks', 'commit-msg')
  assert.match(readFileSync(hook, 'utf8'), /node \.verification-setup\/bin\/commit-check\.mjs "\$1"/)
  assert.ok(statSync(hook).mode & 0o100, '훅이 실행 가능하다')
})

test('init: baseSetup 은 생태계마다 제안하고 이미 있으면 그대로 두며 모르는 생태계에는 넣지 않는다', () => {
  const draft = (dir) => JSON.parse(node(join(SCRIPTS, 'init.mjs'), ['--repo', dir, '--write']).out.length ? readFileSync(join(dir, '.verification-setup.json'), 'utf8') : '{}')
  const npm = tempDir()
  git(npm, 'init', '-q', '-b', 'main')
  writeFileSync(join(npm, 'package.json'), JSON.stringify({ name: 'app', workspaces: ['packages/*'] }))
  mkdirSync(join(npm, 'packages', 'a'), { recursive: true })
  writeFileSync(join(npm, 'packages', 'a', 'package.json'), JSON.stringify({ name: 'a' }))
  assert.equal(draft(npm).baseSetup, 'npm ci --offline')
  const yarn = tempDir()
  git(yarn, 'init', '-q', '-b', 'main')
  writeFileSync(join(yarn, 'package.json'), JSON.stringify({ name: 'app', workspaces: ['packages/*'] }))
  writeFileSync(join(yarn, 'yarn.lock'), '')
  mkdirSync(join(yarn, 'packages', 'a'), { recursive: true })
  writeFileSync(join(yarn, 'packages', 'a', 'package.json'), JSON.stringify({ name: 'a' }))
  assert.equal(draft(yarn).baseSetup, 'yarn install --immutable')
  const go = tempDir()
  git(go, 'init', '-q', '-b', 'main')
  writeFileSync(join(go, 'go.mod'), 'module example.com/app\n')
  assert.ok(!('baseSetup' in draft(go)))
  const own = example('structure-move-misplaced-file')
  setConfig(own, { baseSetup: 'make deps' })
  assert.equal(draft(own).baseSetup, 'make deps')
})

test('init: 이미 있는 프로젝트 파일 칸은 그대로 두고 없는 칸만 더한다', () => {
  const dir = example('structure-move-misplaced-file')
  const before = JSON.parse(readFileSync(join(dir, '.verification-setup.json'), 'utf8'))
  const result = node(fakePlugin({ withCommitCheck: false }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  const after = JSON.parse(readFileSync(join(dir, '.verification-setup.json'), 'utf8'))
  for (const [key, value] of Object.entries(before)) assert.deepEqual(after[key], value, key)
  assert.deepEqual(after.tests, ['**/*.test.*', '**/*.spec.*'])
})

test('init: 지도 폴더가 정해져 있으면 guarded 초안에 그 폴더를 넣는다', () => {
  const dir = example('structure-move-misplaced-file')
  const config = JSON.parse(readFileSync(join(dir, '.verification-setup.json'), 'utf8'))
  delete config.guarded
  writeFileSync(join(dir, '.verification-setup.json'), JSON.stringify({ ...config, maps: 'testing/maps/' }))
  const result = node(fakePlugin({ withCommitCheck: false }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  assert.deepEqual(JSON.parse(readFileSync(join(dir, '.verification-setup.json'), 'utf8')).guarded, ['.verification-setup.json', '.verification-setup/', 'testing/maps/'])
})

test('init: 복사본에 commit-check.mjs 가 없으면 훅을 걸지 않는다', () => {
  const dir = example('structure-move-misplaced-file')
  const result = node(fakePlugin({ withCommitCheck: false }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  assert.ok(!existsSync(join(dir, '.git', 'hooks', 'commit-msg')))
  assert.match(result.out, /commit-check\.mjs 가 복사본에 없어 훅을 걸지 않는다/)
})

test('init: .husky 가 있으면 훅 파일을 쓰지 않고 넣을 줄을 낸다', () => {
  const dir = example('structure-move-misplaced-file')
  mkdirSync(join(dir, '.husky'))
  const result = node(fakePlugin({ withCommitCheck: true }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  assert.ok(!existsSync(join(dir, '.git', 'hooks', 'commit-msg')))
  assert.ok(!existsSync(join(dir, '.husky', 'commit-msg')))
  assert.match(result.out, /\.husky\/commit-msg 에 넣을 줄/)
  assert.match(result.out, /node \.verification-setup\/bin\/commit-check\.mjs "\$1"/)
})

test('init: core.hooksPath 가 설정돼 있으면 훅 파일을 쓰지 않는다', () => {
  const dir = example('structure-move-misplaced-file')
  git(dir, 'config', 'core.hooksPath', '.githooks')
  const result = node(fakePlugin({ withCommitCheck: true }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  assert.ok(!existsSync(join(dir, '.git', 'hooks', 'commit-msg')))
  assert.ok(!existsSync(join(dir, '.githooks')))
  assert.match(result.out, /core\.hooksPath/)
})

test('init: commit-msg 훅이 이미 있으면 덮지 않는다(.sample 은 없는 것으로 본다)', () => {
  const dir = example('structure-move-misplaced-file')
  const hooks = join(dir, '.git', 'hooks')
  mkdirSync(hooks, { recursive: true })
  writeFileSync(join(hooks, 'commit-msg.sample'), '#!/bin/sh\necho sample\n')
  writeFileSync(join(hooks, 'commit-msg'), '#!/bin/sh\necho mine\n')
  chmodSync(join(hooks, 'commit-msg'), 0o755)
  const result = node(fakePlugin({ withCommitCheck: true }), ['--repo', dir, '--write'])
  assert.equal(result.status, 0, result.err)
  assert.equal(readFileSync(join(hooks, 'commit-msg'), 'utf8'), '#!/bin/sh\necho mine\n')
  assert.match(result.out, /commit-msg 훅이 이미 있어 덮지 않는다/)
  rmSync(join(hooks, 'commit-msg'))
  const second = node(fakePlugin({ withCommitCheck: true }), ['--repo', dir, '--write'])
  assert.equal(second.status, 0, second.err)
  assert.match(readFileSync(join(hooks, 'commit-msg'), 'utf8'), /commit-check\.mjs/)
})

test('init: 다시 돌려도 같은 결과', () => {
  const dir = example('structure-move-misplaced-file')
  const init = fakePlugin({ withCommitCheck: true })
  const first = node(init, ['--repo', dir, '--write'])
  assert.equal(first.status, 0, first.err)
  const afterFirst = snapshot(dir)
  const hookFirst = readFileSync(join(dir, '.git', 'hooks', 'commit-msg'), 'utf8')
  const second = node(init, ['--repo', dir, '--write'])
  assert.equal(second.status, 0, second.err)
  assert.deepEqual(snapshot(dir), afterFirst)
  assert.equal(readFileSync(join(dir, '.git', 'hooks', 'commit-msg'), 'utf8'), hookFirst)
  assert.match(second.out, /더할 칸이 없다/)
})

test('init: --write 는 다른 복사본을 덮지 않고 --update 는 복사만 다시 한다', () => {
  const dir = example('structure-move-misplaced-file')
  const init = fakePlugin({ withCommitCheck: true })
  node(init, ['--repo', dir, '--write'])
  const copy = join(dir, '.verification-setup', 'bin', 'overflow.mjs')
  writeFileSync(copy, '// 손으로 고친 복사본\n')
  const config = readFileSync(join(dir, '.verification-setup.json'), 'utf8')
  const kept = node(init, ['--repo', dir, '--write'])
  assert.equal(kept.status, 0, kept.err)
  assert.equal(readFileSync(copy, 'utf8'), '// 손으로 고친 복사본\n')
  assert.match(kept.out, /다르다 — 건너뜀/)
  const updated = node(init, ['--repo', dir, '--update'])
  assert.equal(updated.status, 0, updated.err)
  assert.notEqual(readFileSync(copy, 'utf8'), '// 손으로 고친 복사본\n')
  assert.equal(readFileSync(join(dir, '.verification-setup.json'), 'utf8'), config)
})

test('init: 복사본은 플러그인 없이 혼자 돈다', () => {
  const dir = example('structure-split-package')
  node(fakePlugin({ withCommitCheck: false }), ['--repo', dir, '--write'])
  const copy = join(dir, '.verification-setup', 'bin', 'structure-check.mjs')
  const result = node(copy, ['--repo', dir])
  assert.equal(result.status, 0, result.err)
  assert.match(result.out, /나눌 후보: core/)
})

test('init: pnpm 이 아닌 turbo·nx 는 그 도구의 고르기 명령을 쓴다', () => {
  for (const [file, expected] of [
    ['turbo.json', 'turbo run test --affected'],
    ['nx.json', 'nx affected -t test'],
  ]) {
    const dir = example('structure-move-misplaced-file')
    rmSync(join(dir, '.verification-setup.json'))
    writeFileSync(join(dir, file), '{}\n')
    const result = node(join(SCRIPTS, 'init.mjs'), ['--repo', dir])
    assert.equal(result.status, 0, result.err)
    assert.ok(result.out.includes('"select": "' + expected + '"'), result.out)
  }
})

test('init: 알아보지 못한 생태계는 select·selectRange 를 아직 정할 것으로 남긴다', () => {
  const dir = tempDir()
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'go.mod'), 'module example.com/app\n')
  const result = node(join(SCRIPTS, 'init.mjs'), ['--repo', dir])
  assert.equal(result.status, 0, result.err)
  assert.match(result.out, /생태계: go/)
  assert.match(result.out, /- select — /)
  assert.match(result.out, /- selectRange — /)
  assert.ok(result.out.includes('"fullRun"'))
  assert.ok(result.out.includes('go test'))
})

test('pick-range: 바뀐 패키지와 그것에 기대는 패키지를 낸다', () => {
  const dir = example('structure-move-misplaced-file', { commit: true })
  writeFileSync(join(dir, 'packages', 'store', 'src', 'index.js'), readFileSync(join(dir, 'packages', 'store', 'src', 'index.js'), 'utf8') + '\n')
  git(dir, 'commit', '-q', '-am', 'store')
  const store = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(store.status, 0, store.err)
  assert.deepEqual(JSON.parse(store.out), ['@memo/agent', '@memo/api', '@memo/store'])
  writeFileSync(join(dir, 'packages', 'agent', 'src', 'index.js'), readFileSync(join(dir, 'packages', 'agent', 'src', 'index.js'), 'utf8') + '\n')
  git(dir, 'commit', '-q', '-am', 'agent')
  const agent = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(agent.status, 0, agent.err)
  assert.deepEqual(JSON.parse(agent.out), ['@memo/agent'])
})

test('pick-range: 잠금 파일이 바뀌면 전부와 까닭', () => {
  const dir = example('structure-move-misplaced-file', { commit: true })
  writeFileSync(join(dir, 'pnpm-lock.yaml'), readFileSync(join(dir, 'pnpm-lock.yaml'), 'utf8') + '\n# 바뀜\n')
  git(dir, 'commit', '-q', '-am', 'lock')
  const result = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(result.status, 0, result.err)
  const data = JSON.parse(result.out)
  assert.deepEqual(data.units, ['@memo/agent', '@memo/api', '@memo/store'])
  assert.match(data.reason, /pnpm-lock\.yaml/)
})

test('pick-range: 문서만 바뀌면 빈 배열', () => {
  const dir = example('structure-move-misplaced-file')
  setConfig(dir, { docs: ['**/*.md'], maps: 'testing/maps/' })
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'base')
  writeFileSync(join(dir, 'README.md'), readFileSync(join(dir, 'README.md'), 'utf8') + '\n문서\n')
  git(dir, 'commit', '-q', '-am', 'docs')
  const docs = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(docs.status, 0, docs.err)
  assert.deepEqual(JSON.parse(docs.out), [])
})

test('pick-range: 지도만 바뀌면 빈 배열이고, 지도와 패키지 파일이 같이 바뀌면 그 패키지와 기대는 패키지만', () => {
  const dir = example('structure-move-misplaced-file')
  setConfig(dir, { docs: ['**/*.md'], maps: 'testing/maps/', areas: 'testing/areas.json' })
  mkdirSync(join(dir, '.verification-setup'), { recursive: true })
  writeFileSync(join(dir, 'testing', 'areas.json'), '[]\n')
  writeFileSync(join(dir, '.verification-setup', 'note.txt'), 'a\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'base')
  const append = (rel) => writeFileSync(join(dir, rel), readFileSync(join(dir, rel), 'utf8') + '\n')
  append('testing/maps/api.md')
  append('testing/areas.json')
  append('.verification-setup.json')
  append('.verification-setup/note.txt')
  git(dir, 'commit', '-q', '-am', 'definitions only')
  const only = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(only.status, 0, only.err)
  assert.deepEqual(JSON.parse(only.out), [])
  append('testing/maps/api.md')
  append('packages/agent/src/index.js')
  git(dir, 'commit', '-q', '-am', 'map and package')
  const mixed = pickRange(dir, 'HEAD~1', 'HEAD')
  assert.equal(mixed.status, 0, mixed.err)
  assert.deepEqual(JSON.parse(mixed.out), ['@memo/agent'])
})

test('pick-range: 바뀐 것이 없으면 빈 배열', () => {
  const dir = example('structure-move-misplaced-file', { commit: true })
  const result = pickRange(dir, 'HEAD', 'HEAD')
  assert.equal(result.status, 0, result.err)
  assert.deepEqual(JSON.parse(result.out), [])
})

test('pick-range: 지원하지 않는 생태계는 끝 2', () => {
  const dir = tempDir()
  git(dir, 'init', '-q', '-b', 'main')
  writeFileSync(join(dir, 'go.mod'), 'module example.com/app\n')
  writeFileSync(join(dir, '.verification-setup.json'), '{}\n')
  git(dir, 'add', '-A')
  git(dir, 'commit', '-q', '-m', 'base')
  const result = pickRange(dir, 'HEAD', 'HEAD')
  assert.equal(result.status, 2)
  assert.match(result.err, /지원 안 함: go/)
})

test('pick-range: 프로젝트 파일이 없으면 끝 2, 비교 못 하는 리비전도 끝 2', () => {
  const dir = example('structure-move-misplaced-file', { commit: true })
  const missing = pickRange(dir, 'nope', 'HEAD')
  assert.equal(missing.status, 2)
  assert.match(missing.err, /비교하지 못했다/)
  rmSync(join(dir, '.verification-setup.json'))
  const noConfig = pickRange(dir, 'HEAD', 'HEAD')
  assert.equal(noConfig.status, 2)
  assert.match(noConfig.err, /프로젝트 파일 없음/)
})
