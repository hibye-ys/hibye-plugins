import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const PLUGIN = resolve(import.meta.dirname, '..')
const EXAMPLE = join(PLUGIN, 'skills/verification-setup/evals/link-select-affected/files')
const MAP_CHECK = join(PLUGIN, 'scripts/map-check.mjs')
const FLOW_SELECT = join(PLUGIN, 'scripts/flow-select.mjs')

const { parseMapText: parseInCheck } = await import(MAP_CHECK)
const { parseMapText: parseInSelect } = await import(FLOW_SELECT)

const ENTRYPOINTS = [
  'GET /notes', 'POST /notes', 'GET /notes/:id', 'POST /notes/:id/archive',
  'GET /tags', 'PATCH /tags/:id', 'DELETE /tags/:id',
  'cli init', 'cli export', 'cli reindex',
  'job export', 'job reindex',
  'client notes.list', 'client notes.create', 'client notes.archive',
  'client tags.list', 'client tags.rename', 'client tags.remove',
]

const FLOWS = ['흐름 http/notes-create', '흐름 http/tags-manage', '흐름 jobs/export', '흐름 jobs/reindex']

const PROJECT = {
  maps: 'testing/maps/',
  entrypoints: 'node scripts/entrypoints-list.mjs',
  tests: ['packages/*/test/**/*.test.js', 'links/**/*.test.js'],
  budget: { '아픈 곳': 3, 보통: 1, 읽기만: 1, 계산: 1, 연결: 1 },
  minTests: { '아픈 곳': 2 },
  areas: 'testing/areas.json',
  docs: ['**/*.md', 'docs/**'],
  flowFile: 'links/{name}.test.js',
}

const md = (text) => text.replaceAll('~', String.fromCharCode(96))

function git(root, ...args) {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout
}

function commit(root, message) {
  git(root, 'add', '-A')
  git(root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '-m', message)
}

function makeRepo(files, project = PROJECT) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vs-map-flow-')))
  git(root, 'init', '-q')
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  if (project) writeFileSync(join(root, '.verification-setup.json'), JSON.stringify(project, null, 2))
  commit(root, 'base')
  return root
}

function makeExample(project = PROJECT) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vs-map-flow-')))
  cpSync(EXAMPLE, root, { recursive: true, filter: (src) => !src.includes('node_modules') })
  writeEntrypoints(root, ENTRYPOINTS)
  if (project) writeFileSync(join(root, '.verification-setup.json'), JSON.stringify(project, null, 2))
  git(root, 'init', '-q')
  commit(root, 'base')
  return root
}

function writeEntrypoints(root, names) {
  writeFileSync(join(root, 'scripts/entrypoints-list.mjs'), 'console.log(JSON.stringify(' + JSON.stringify(names) + '))\n')
}

function put(root, rel, fn) {
  const file = join(root, rel)
  const before = readFileSync(file, 'utf8')
  const after = fn(before)
  assert.notEqual(after, before, rel + ' 이 바뀌지 않았다')
  writeFileSync(file, after)
}

function setProject(root, patch) {
  const file = join(root, '.verification-setup.json')
  const next = { ...JSON.parse(readFileSync(file, 'utf8')), ...patch }
  writeFileSync(file, JSON.stringify(next, null, 2))
}

function check(root, ...args) {
  const run = spawnSync(process.execPath, [MAP_CHECK, '--repo', root, ...args], { encoding: 'utf8' })
  return { status: run.status, out: run.stdout, err: run.stderr, lines: run.stdout.split('\n').filter(Boolean) }
}

function problemNumbers(result) {
  return result.lines.filter((l) => /^\d+\. /.test(l)).map((l) => l.split('.')[0])
}

function select(root, base = 'HEAD~1', head = 'HEAD') {
  const run = spawnSync(process.execPath, [FLOW_SELECT, '--repo', root, '--base', base, '--head', head], { encoding: 'utf8' })
  return { status: run.status, err: run.stderr, ...(run.stdout.trim() ? JSON.parse(run.stdout) : {}) }
}

function touch(root, rel) {
  put(root, rel, (text) => text + '\nexport const touched = 1\n')
}

test('map-check: 예제 지도와 코드·테스트가 맞으면 문제 0 이고 끝 0', () => {
  const root = makeExample()
  const result = check(root)
  assert.equal(result.status, 0, result.out + result.err)
  assert.equal(result.lines.at(-1), '대조: 문제 0')
})

function exampleCheckMap(root) {
  mkdirSync(join(root, 'node_modules/@tagdesk'), { recursive: true })
  for (const name of readdirSync(join(root, 'packages'))) symlinkSync(join(root, 'packages', name), join(root, 'node_modules/@tagdesk', name))
  const run = spawnSync(process.execPath, ['scripts/check-map.mjs'], { cwd: root, encoding: 'utf8' })
  return run.stdout.split('\n').filter((l) => /^\d+\. /.test(l))
}

const problemKey = (line) => {
  const [num, ...rest] = line.split('. ')
  return num + '|' + rest.join('. ').split(': ').slice(1).join(': ').split(/ 테스트 \d| \(/)[0]
}

test('map-check: 예제의 scripts/check-map.mjs 와 같은 문제 목록을 낸다', () => {
  const clean = makeExample()
  assert.deepEqual(exampleCheckMap(clean), [])
  assert.equal(check(clean).status, 0)

  const root = makeExample()
  const getTags = md('| ~GET /tags~')
  put(root, 'testing/maps/api.md', (t) => t.split('\n').filter((l) => !l.startsWith(getTags)).join('\n'))
  put(root, 'packages/api/test/notes.test.js', (t) => t + "\ntest('POST /notes — 하나 더', () => {})\ntest('GET /nowhere — 아무 줄도 아니다', () => {})\n")
  put(root, 'packages/api/test/tags.test.js', (t) => t.replace('DELETE /tags/:id — 없는 태그는 404 이고 다른 태그는 그대로다', 'PATCH /tags/:id — 이름을 바꾸면 노트에 바뀐 이름이 보인다'))
  const theirs = exampleCheckMap(root).map(problemKey).sort()
  const ours = check(root).lines.filter((l) => /^\d+\. /.test(l)).map(problemKey).sort()
  assert.deepEqual(theirs, ['1|GET /tags', '3|DELETE /tags/:id', '3|PATCH /tags/:id', '3|POST /notes', '4|GET /nowhere — 아무 줄도 아니다'])
  assert.deepEqual(ours, theirs)
})

test('map-check 1: 코드에 있는 진입점이 지도에 없으면 잡고, 있으면 통과한다', () => {
  const root = makeExample()
  writeEntrypoints(root, [...ENTRYPOINTS, 'GET /extra'])
  const result = check(root)
  assert.equal(result.status, 1)
  assert.deepEqual(problemNumbers(result), ['1'])
  assert.match(result.out, /1\. 코드의 진입점이 지도에 없다: GET \/extra/)
})

test('map-check 2: 지도의 진입점이 코드에 없으면 잡고, 계산 줄과 흐름 줄은 빼 준다', () => {
  const root = makeExample()
  writeEntrypoints(root, ENTRYPOINTS.filter((n) => n !== 'cli init'))
  const result = check(root)
  assert.deepEqual(problemNumbers(result), ['2'])
  assert.match(result.out, /2\. 지도의 진입점이 코드에 없다: cli init \(testing\/maps\/cli\.md\)/)
  assert.equal(check(makeExample()).status, 0)
})

test('map-check 3: 예산을 넘기면 잡고, 예산 안이면 통과한다', () => {
  const root = makeExample()
  put(root, 'packages/api/test/notes.test.js', (t) => t + "\ntest('POST /notes — 하나 더', () => {})\n")
  const result = check(root)
  assert.deepEqual(problemNumbers(result), ['3'])
  assert.match(result.out, /3\. 예산 넘침: POST \/notes 테스트 2개 > 1개 \(testing\/maps\/api\.md\)/)
})

test('map-check 3: 아픈 곳의 하한에 못 미치면 잡는다', () => {
  const root = makeExample()
  put(root, 'packages/api/test/tags.test.js', (t) => t.replace('DELETE /tags/:id — 없는 태그는 404 이고 다른 태그는 그대로다', 'PATCH /tags/:id — 이름을 바꾸면 노트에 바뀐 이름이 보인다'))
  const result = check(root)
  assert.ok(problemNumbers(result).includes('3'), result.out)
  assert.match(result.out, /3\. 테스트가 모자란다: DELETE \/tags\/:id \(아픈 곳\) 1개 < 2개/)
})

test('map-check 3: 모르는 등급은 문제다', () => {
  const root = makeExample()
  put(root, 'testing/maps/shared.md', (t) => t.replace('| shared | 계산 |', '| shared | 이상함 |'))
  const result = check(root)
  assert.deepEqual(problemNumbers(result), ['2', '3'])
  assert.match(result.out, /3\. 모르는 등급: 이상함 \(normalizeTag\)/)
})

test('map-check 4: 지도에 없는 테스트 이름을 잡고, " — " 없는 접두사는 인정하지 않는다', () => {
  const root = makeExample()
  put(root, 'packages/api/test/notes.test.js', (t) => t + "\ntest('GET /nowhere — 아무 줄도 아니다', () => {})\ntest('POST /notes 만 같다', () => {})\n")
  const result = check(root)
  assert.deepEqual(problemNumbers(result), ['4', '4'])
  assert.match(result.out, /4\. 지도에 없는 테스트: GET \/nowhere — 아무 줄도 아니다 \(packages\/api\/test\/notes\.test\.js\)/)
  assert.match(result.out, /4\. 지도에 없는 테스트: POST \/notes 만 같다/)
})

test('map-check: 시험 이름은 test(·it( 의 작은·큰·역따옴표 첫 인자에서 뽑는다', () => {
  const root = makeRepo(
    {
      'maps/m.md': md('| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| ~z~ | 보통 | x | 없음 — 일부러 |\n'),
      'src/a.test.js': md("test('a — 작은', () => {})\nit(\"b — 큰\", () => {})\ntest(~c — 역따옴표~, () => {})\ntest(fn)\n"),
    },
    { maps: 'maps/', tests: ['src/**/*.test.js'], budget: { 보통: 5 } },
  )
  const result = check(root)
  assert.deepEqual(problemNumbers(result), ['4', '4', '4'])
  assert.match(result.out, /지도에 없는 테스트: a — 작은/)
  assert.match(result.out, /지도에 없는 테스트: b — 큰/)
  assert.match(result.out, /지도에 없는 테스트: c — 역따옴표/)
})

test('map-check: describe 안쪽 시험이 줄 이름으로 시작하면 4번이 걸리지 않고 예산에 1 로 센다', () => {
  const root = makeRepo(
    {
      'maps/m.md': md('| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| ~POST /notes~ | 보통 | 만든다 | ~POST /notes — 주인이 만든다~ |\n'),
      'src/a.test.js': "describe('POST /notes', () => {\n  test('POST /notes — 주인이 만든다', () => {})\n})\n",
    },
    { maps: 'maps/', tests: ['src/**/*.test.js'], budget: { 보통: 1 } },
  )
  const ok = check(root)
  assert.equal(ok.status, 0, ok.out)
  assert.match(ok.lines.at(-1), /^대조: 문제 0/)

  put(root, 'src/a.test.js', (t) => t.replace('})\n})\n', "})\n  test('POST /notes — 하나 더', () => {})\n})\n"))
  const over = check(root)
  assert.deepEqual(problemNumbers(over), ['3'])
  assert.match(over.out, /3\. 예산 넘침: POST \/notes 테스트 2개 > 1개/)
})

test('map-check: describe 이름은 무엇이든 시험으로 세지 않는다', () => {
  const root = makeRepo(
    {
      'maps/m.md': md('| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| ~POST /notes~ | 보통 | 만든다 | ~POST /notes — 주인이 만든다~ |\n'),
      'src/a.test.js': "describe('아무 이름이나', () => {\n  test('POST /notes — 주인이 만든다', () => {})\n})\ndescribe('POST /notes — 이것도 세지 않는다', () => {})\n",
    },
    { maps: 'maps/', tests: ['src/**/*.test.js'], budget: { 보통: 1 } },
  )
  const result = check(root)
  assert.equal(result.status, 0, result.out)
  assert.match(result.lines.at(-1), /^대조: 문제 0/)
})

test('map-check: testNames 명령이 있으면 그 목록을 쓴다', () => {
  const root = makeExample()
  writeFileSync(join(root, 'scripts/names.mjs'), 'console.log(JSON.stringify([{ name: "GET /nowhere — 파이썬 함수 이름", file: "tests/test_x.py" }]))\n')
  setProject(root, { testNames: 'node scripts/names.mjs' })
  const result = check(root)
  assert.ok(problemNumbers(result).includes('4'))
  assert.match(result.out, /4\. 지도에 없는 테스트: GET \/nowhere — 파이썬 함수 이름 \(tests\/test_x\.py\)/)
  assert.ok(!result.out.includes('POST /notes — 제목과 태그로 만든다'))
})

test('map-check: entrypoints 칸이 없으면 1·2 를 건너뛰고 끝 줄에 통과가 아니라고 적는다', () => {
  const { entrypoints, ...rest } = PROJECT
  const root = makeExample(rest)
  const result = check(root)
  assert.equal(result.status, 0, result.out)
  assert.ok(result.lines.includes('진입점 명령 없음 — 1·2 건너뜀'))
  assert.match(result.lines.at(-1), /^대조: 문제 0 · 1·2 건너뜀/)
})

test('map-check: 지도를 읽지 못하면 문제로 내고 끝 1 이다', () => {
  const noFile = makeExample()
  setProject(noFile, { maps: 'testing/nowhere/' })
  const a = check(noFile)
  assert.equal(a.status, 1)
  assert.match(a.out, /^0\. 지도를 읽지 못했다/m)

  const noHeader = makeExample()
  writeFileSync(join(noHeader, 'testing/maps/api.md'), md('| 진입점 | 등급 |\n| ~GET /x~ | 보통 |\n'))
  const b = check(noHeader)
  assert.equal(b.status, 1)
  assert.match(b.out, /0\. 지도를 읽지 못했다: 머리 줄 없는 표 1개 \(testing\/maps\/api\.md\)/)
  assert.match(b.lines.at(-1), /^대조: 문제 /)
})

test('map-check: 프로젝트 파일이 없으면 한 줄과 끝 2 다', () => {
  const root = makeExample(null)
  const result = check(root)
  assert.equal(result.status, 2)
  assert.match(result.err, /프로젝트 파일 없음/)
})

test('map-check: --json 은 문제 목록과 건너뜀을 낸다', () => {
  const { entrypoints, ...rest } = PROJECT
  const root = makeExample(rest)
  put(root, 'packages/api/test/notes.test.js', (t) => t + "\ntest('GET /nowhere — x', () => {})\n")
  const result = check(root, '--json')
  const data = JSON.parse(result.out)
  assert.equal(result.status, 1)
  assert.equal(data.count, 1)
  assert.deepEqual(data.skipped, ['1', '2'])
  assert.equal(data.problems[0].num, '4')
})

test('map-check: 쓰는 법을 --help 로 낸다', () => {
  const run = spawnSync(process.execPath, [MAP_CHECK, '--help'], { encoding: 'utf8' })
  assert.equal(run.status, 0)
  assert.match(run.stdout, /사용: node map-check\.mjs/)
})

test('flow-select: 영역 안 파일 하나를 바꾸면 그 영역의 줄을 잇는 흐름만 고른다', () => {
  const root = makeExample()
  touch(root, 'packages/worker/src/jobs/export.js')
  commit(root, 'worker export')
  assert.deepEqual(select(root), { status: 0, err: '', units: ['흐름 jobs/export'], reason: '' })
})

test('flow-select: 한 영역이 여러 흐름의 입력이면 그 흐름들만 고르고 전부는 아니다', () => {
  const root = makeExample()
  touch(root, 'packages/api/src/routes/notes.js')
  commit(root, 'api notes')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 http/notes-create', '흐름 http/tags-manage'])
  assert.equal(result.reason, '')
})

test('flow-select: 흐름 시험 파일을 바꾸면 그 흐름을 고른다', () => {
  const root = makeExample()
  touch(root, 'links/jobs/reindex.test.js')
  commit(root, 'flow test')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 jobs/reindex'])
  assert.equal(result.reason, '')
})

test('flow-select: 지도 줄 하나의 글을 바꾸면 그 줄을 잇는 흐름만 고른다', () => {
  const root = makeExample()
  put(root, 'testing/maps/api.md', (t) => t.replace('이름을 바꾸면 노트에 바뀐 이름이 보인다 |', '이름을 바꾸면 노트와 목록에 바뀐 이름이 보인다 |'))
  commit(root, 'map line')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 http/tags-manage'])
  assert.equal(result.reason, '')
})

test('flow-select: 새 지도 파일의 줄은 모두 새로 생긴 줄로 쳐서 그 줄을 잇는 흐름을 고른다', () => {
  const root = makeExample()
  put(root, 'testing/maps/links.md', (t) => t.replace(md('| ~cli export~, ~job export~ |'), md('| ~cli export~, ~job export~, ~cli purge~ |')))
  commit(root, 'flow names a line that is not mapped yet')
  writeFileSync(
    join(root, 'testing/maps/ops.md'),
    md('| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|---|\n| ~cli purge~ | cli-export | 보통 | 비운다 | 없음 — 아직 |\n'),
  )
  commit(root, 'new map')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 jobs/export'])
  assert.equal(result.reason, '')
})

test('flow-select: 영역 정의가 옮겨지면 기준 판 정의로 고른 것과 머리 판 정의로 고른 것을 합친다', () => {
  const root = makeExample()
  put(root, 'testing/areas.json', (t) =>
    t
      .replace('"paths": ["packages/api/src/routes/tags.js", ', '"paths": [')
      .replace('"paths": ["packages/shared/src/"]', '"paths": ["packages/shared/src/", "packages/api/src/routes/tags.js"]'),
  )
  touch(root, 'packages/api/src/routes/tags.js')
  commit(root, 'move ownership')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 http/tags-manage'])
  assert.equal(result.reason, '')
})

test('flow-select: 어느 영역에도 없는 파일이 바뀌면 전부 고르고 까닭을 적는다', () => {
  const root = makeExample()
  touch(root, 'links/helpers.js')
  commit(root, 'outside')
  const result = select(root)
  assert.deepEqual(result.units, FLOWS)
  assert.match(result.reason, /links\/helpers\.js 이 어느 영역에도 없다/)
})

test('flow-select: 잠금 파일도 영역 밖이라 전부 고른다', () => {
  const root = makeExample()
  put(root, 'pnpm-lock.yaml', (t) => t + '\n# x\n')
  commit(root, 'lock')
  const result = select(root)
  assert.deepEqual(result.units, FLOWS)
  assert.match(result.reason, /pnpm-lock\.yaml 이 어느 영역에도 없다/)
})

test('flow-select: 흐름 시험 파일이 아닌 시험 파일만 바뀌면 영역 밖이어도 빈 목록이다', () => {
  const root = makeExample()
  touch(root, 'packages/api/test/notes.test.js')
  commit(root, 'package test only')
  assert.deepEqual(select(root), { status: 0, err: '', units: [], reason: '' })
})

test('flow-select: flowFile 이 없으면 tests 글롭에 맞는 파일은 모두 아무것도 고르지 않는다', () => {
  const root = makeExample({ ...PROJECT, flowFile: undefined })
  touch(root, 'links/jobs/reindex.test.js')
  commit(root, 'test only')
  assert.deepEqual(select(root), { status: 0, err: '', units: [], reason: '' })
})

test('flow-select: 문서만 바뀌면 빈 목록이다', () => {
  const root = makeExample()
  put(root, 'README.md', (t) => t + '\n문장\n')
  commit(root, 'docs')
  assert.deepEqual(select(root), { status: 0, err: '', units: [], reason: '' })
})

test('flow-select: 지도 폴더 안 지도 파일은 docs 글롭에 맞아도 문서로 치지 않는다', () => {
  const root = makeExample()
  put(root, 'testing/maps/links.md', (t) => t.replace('CLI 로 내보내면 워커가 노트 파일을 쓴다 |', 'CLI 로 내보내면 워커가 노트 파일을 쓰고 끝낸다 |'))
  commit(root, 'map only')
  assert.deepEqual(select(root).units, ['흐름 jobs/export'])
})

test('flow-select: 없는 이름을 적은 흐름이 있으면 전부 고르고 까닭을 적는다', () => {
  const root = makeExample()
  put(root, 'testing/maps/links.md', (t) => t.replace(md('~job reindex~ | ~cli init~ |'), md('~job reindx~ | ~cli init~ |')))
  commit(root, 'typo')
  const result = select(root)
  assert.deepEqual(result.units, FLOWS)
  assert.match(result.reason, /흐름 jobs\/reindex 가 적은 이름을 지도에서 못 찾는다: job reindx/)
})

test('flow-select: 기준을 못 찾으면 전부 고르고 까닭을 적는다', () => {
  const root = makeExample()
  const result = select(root, 'no-such-rev', 'HEAD')
  assert.equal(result.status, 0)
  assert.deepEqual(result.units, FLOWS)
  assert.match(result.reason, /기준 no-such-rev 를 찾지 못했다/)
})

test('flow-select: 머리 판의 지도를 읽지 못하면 끝 1 이고 까닭을 적는다', () => {
  const root = makeExample()
  writeFileSync(join(root, 'testing/maps/api.md'), md('| 진입점 | 등급 |\n| ~GET /x~ | 보통 |\n'))
  commit(root, 'broken map')
  const result = select(root)
  assert.equal(result.status, 1)
  assert.deepEqual(result.units, [])
  assert.match(result.reason, /지도를 읽지 못해 전부 돌려야 한다/)
})

test('flow-select: areas 칸이 없으면 워크스페이스 패키지 폴더가 영역이고 이름은 폴더 이름이다', () => {
  const root = makeRepo(
    {
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/notes/src/a.js': 'export const a = 1\n',
      'packages/tags/src/b.js': 'export const b = 1\n',
      'testing/maps/notes.md': md('| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| ~POST /notes~ | 보통 | 만든다 | 없음 — 예 |\n'),
      'testing/maps/tags.md': md('| 진입점 | 영역 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|---|\n| ~GET /tags~ | tags | 읽기만 | 목록 | 없음 — 예 |\n'),
      'testing/maps/links.md': md('| 흐름 | 확인하는 줄 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| ~흐름 a/make~ | ~POST /notes~ | 만든다 | 없음 — 예 |\n| ~흐름 b/list~ | ~GET /tags~ | 본다 | 없음 — 예 |\n'),
    },
    { maps: 'testing/maps/' },
  )
  touch(root, 'packages/notes/src/a.js')
  commit(root, 'notes')
  const result = select(root)
  assert.deepEqual(result.units, ['흐름 a/make'])
  assert.equal(result.reason, '')
  touch(root, 'packages/tags/src/b.js')
  commit(root, 'tags')
  assert.deepEqual(select(root).units, ['흐름 b/list'])
})

test('flow-select: 프로젝트 파일이 없으면 끝 2 이고, --help 가 쓰는 법을 낸다', () => {
  const root = makeExample(null)
  const result = select(root, 'HEAD', 'HEAD')
  assert.equal(result.status, 2)
  assert.match(result.err, /프로젝트 파일 없음/)
  const help = spawnSync(process.execPath, [FLOW_SELECT, '--help'], { encoding: 'utf8' })
  assert.equal(help.status, 0)
  assert.match(help.stdout, /사용: node flow-select\.mjs --base/)
})

test('두 스크립트의 지도 파서는 같은 글이고 같은 줄 목록을 낸다', () => {
  assert.equal(parseInCheck.toString(), parseInSelect.toString())
  const dir = join(EXAMPLE, 'testing/maps')
  let lines = 0
  for (const f of ['api.md', 'cli.md', 'client.md', 'links.md', 'shared.md', 'worker.md']) {
    const text = readFileSync(join(dir, f), 'utf8')
    const a = parseInCheck('testing/maps/' + f, text)
    const b = parseInSelect('testing/maps/' + f, text)
    assert.deepEqual(a, b)
    lines += a.lines.length
  }
  assert.equal(lines, 26)
  const links = parseInCheck('testing/maps/links.md', readFileSync(join(dir, 'links.md'), 'utf8'))
  const tags = links.lines.find((l) => l.name === '흐름 http/tags-manage')
  assert.equal(tags.kind, 'flow')
  assert.equal(tags.area, 'links')
  assert.deepEqual(tags.refs, ['client tags.rename', 'PATCH /tags/:id', 'client notes.create', 'POST /notes', 'client tags.list', 'GET /tags', 'client notes.list', 'GET /notes'])
})
