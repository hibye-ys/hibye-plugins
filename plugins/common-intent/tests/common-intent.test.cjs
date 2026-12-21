'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync, spawnSync } = require('node:child_process')
const runtime = require('../scripts/common-intent.cjs')

const PLUGIN = path.resolve(__dirname, '..')
const REPO = path.resolve(PLUGIN, '../..')
const SCRIPT = path.join(PLUGIN, 'scripts/common-intent.cjs')
const FIXTURES = path.join(__dirname, 'fixtures/intent')

function makeRepo(t, config, projectFiles = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'common-intent-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  execFileSync('git', ['init', '-q'], { cwd: root })
  if (config !== undefined) fs.writeFileSync(path.join(root, '.common-intent.json'), typeof config === 'string' ? config : JSON.stringify(config))
  for (const [rel, text] of Object.entries(projectFiles)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  return root
}

const render = (cwd) => runtime.render({ cwd, intentDir: FIXTURES })

test('설정 파일이 없는 저장소에는 아무것도 넣지 않는다', (t) => {
  assert.equal(render(makeRepo(t)), null)
})

test('고른 파일의 경로와 읽는 때만 넣고 규칙 제목은 넣지 않는다', (t) => {
  const text = render(makeRepo(t, { schema_version: 1, files: ['alpha'] }))
  assert.ok(text.split('\n')[0].endsWith('폴더: ' + FIXTURES + '/'), text)
  assert.match(text, /\n- .+: alpha\.md$/)
  assert.doesNotMatch(text, /ALPHA1|첫 규칙|beta/)
})

test('읽는 때가 같은 파일은 한 줄로 묶는다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'common-intent-when-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const [name, when] of [['one', '시험을 돌릴 때'], ['two', '배포할 때'], ['three', '시험을 돌릴 때']]) fs.writeFileSync(path.join(dir, name + '.md'), '설명: ' + name + ' 파일 — ' + when + '\n\n## ' + name.toUpperCase() + '1 · 항상: 규칙\n- 규칙: 본문.\n')
  const text = runtime.render({ cwd: makeRepo(t, { schema_version: 1, files: ['one', 'two', 'three'] }), intentDir: dir })
  assert.deepEqual(text.split('\n').slice(1), ['- 시험을 돌릴 때: one.md · three.md', '- 배포할 때: two.md'])
})

test('저장소 하위 폴더에서 시작해도 루트 설정을 읽는다', (t) => {
  const root = makeRepo(t, { schema_version: 1, files: ['beta'] }, { 'pkg/a/x.txt': '' })
  assert.match(render(path.join(root, 'pkg/a')), /beta\.md/)
})

test('프로젝트가 대신한 공통 규칙을 표시하고 없는 번호는 알린다', (t) => {
  const root = makeRepo(t, { schema_version: 1, files: ['alpha'], project_intent: 'intent' }, {
    'intent/work.md': '설명: 프로젝트 — 늘\n\n## P3 · 대화: 프로젝트 규칙\n- 규칙: 공통 ALPHA1 대신 이렇게 한다.\n- 공통 대신: ALPHA1, BETA1\n',
  })
  const text = render(root)
  assert.match(text, /공통 대신 프로젝트 결정을 따르는 규칙: ALPHA1 → P3$/m)
  assert.match(text, /COMMON_INTENT_WARN: .*고른 파일에 없는 번호: BETA1/)
})

test('잘못된 설정은 실패 줄만 넣는다', (t) => {
  const cases = [
    [{ schema_version: 1, files: ['alpha'], extra: true }, /모르는 키가 1개 있다/],
    [{ schema_version: 2, files: ['alpha'] }, /schema_version/],
    [{ schema_version: 1, files: [] }, /하나 이상/],
    [{ schema_version: 1, files: ['../alpha'] }, /영어 소문자/],
    [{ schema_version: 1, files: ['alpha', 'alpha'] }, /두 번/],
    [{ schema_version: 1, files: ['gamma'] }, /없는 공통 파일: gamma — 있는 파일: alpha, beta/],
    [{ schema_version: 1, files: ['alpha'], project_intent: '../' }, /저장소 밖/],
    [{ schema_version: 1, files: ['alpha'], project_intent: 'nope' }, /폴더가 없다/],
    ['{not json', /JSON/],
  ]
  for (const [config, pattern] of cases) {
    const text = render(makeRepo(t, config))
    assert.match(text, /^COMMON_INTENT_FAILED: /, JSON.stringify(config))
    assert.match(text, pattern, JSON.stringify(config))
    assert.doesNotMatch(text, /alpha\.md/)
  }
})

test('session-start 는 hook JSON 을 내고, 설정이 없으면 빈 출력이다', (t) => {
  const withConfig = makeRepo(t, { schema_version: 1, files: ['beta'] })
  const run = (cwd) => spawnSync(process.execPath, [SCRIPT, 'session-start', '--host', 'claude'], { input: JSON.stringify({ cwd }), encoding: 'utf8' })
  const none = run(makeRepo(t))
  assert.equal(none.status, 0)
  assert.equal(none.stdout, '')
  const out = run(withConfig)
  assert.equal(out.status, 0)
  const parsed = JSON.parse(out.stdout)
  assert.equal(parsed.hookSpecificOutput.hookEventName, 'SessionStart')
  assert.match(parsed.hookSpecificOutput.additionalContext, /^COMMON_INTENT_FAILED: 없는 공통 파일: beta/)
})

test('출력이 한도를 넘으면 잘림을 알린다', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'common-intent-big-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, 'big.md'), '설명: 큰 파일 — ' + '긴 설명'.repeat(3000) + '\n\n## BIG1 · 항상: 규칙\n- 규칙: 본문.\n')
  const text = runtime.render({ cwd: makeRepo(t, { schema_version: 1, files: ['big'] }), intentDir: dir })
  assert.ok(text.length <= runtime.MAX_CHARS)
  assert.match(text, /잘림: /)
})

test('공통 파일 검사는 접두어 하나·번호 겹침·규칙 줄을 본다', (t) => {
  assert.deepEqual(runtime.checkIntentDir(FIXTURES), [])
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'common-intent-check-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  fs.writeFileSync(path.join(dir, 'one.md'), '설명: 하나 — 시험\n\n## ONE1 · 항상: 가\n- 규칙: 가.\n\n## TWO1 · 항상: 나\n')
  fs.writeFileSync(path.join(dir, 'two.md'), '## TWO1 · 항상: 다\n- 규칙: 다.\n')
  const errors = runtime.checkIntentDir(dir).join('\n')
  assert.match(errors, /one\.md 번호 접두어가 하나가 아니다: ONE, TWO/)
  assert.match(errors, /TWO1 에 "- 규칙:" 줄이 없다/)
  assert.match(errors, /two\.md:1 첫 항목 앞에 "설명:/)
  assert.match(errors, /번호 TWO1 가 .* 와 겹친다/)
})

test('플러그인에 든 공통 파일은 형식 검사를 통과한다', () => {
  assert.deepEqual(runtime.checkIntentDir(), [])
})

test('매니페스트·marketplace·hook 이 같은 판과 같은 스크립트를 가리킨다', () => {
  const read = (rel) => JSON.parse(fs.readFileSync(path.join(REPO, rel), 'utf8'))
  const claude = read('plugins/common-intent/.claude-plugin/plugin.json')
  const codex = read('plugins/common-intent/.codex-plugin/plugin.json')
  assert.equal(claude.name, 'common-intent')
  assert.equal(codex.version, claude.version)
  const entry = read('.claude-plugin/marketplace.json').plugins.find((plugin) => plugin.name === 'common-intent')
  assert.equal(entry.version, claude.version)
  assert.equal(entry.source, './plugins/common-intent')
  assert.equal(read('.agents/plugins/marketplace.json').plugins.find((plugin) => plugin.name === 'common-intent').source.path, './plugins/common-intent')
  assert.deepEqual(read('plugin-hosts.json')['common-intent'], ['claude', 'codex'])
  for (const [rel, host] of [['hooks/hooks.json', 'claude'], ['hooks/codex.json', 'codex']]) {
    const hooks = read('plugins/common-intent/' + rel).hooks.SessionStart[0]
    assert.equal(hooks.matcher, 'startup|resume|clear|compact')
    assert.equal(hooks.hooks[0].command, 'node "$CLAUDE_PLUGIN_ROOT/scripts/common-intent.cjs" session-start --host ' + host)
  }
  assert.equal(codex.hooks, './hooks/codex.json')
})

test('플러그인 공통 파일 전부가 형식 검사를 통과하고, 모두 골라도 1,000자를 넘지 않는다', (t) => {
  assert.deepEqual(runtime.checkIntentDir(), [])
  const files = fs.readdirSync(runtime.INTENT_DIR).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => f.slice(0, -3))
  const root = makeRepo(t, { schema_version: 1, files })
  const out = execFileSync('node', [SCRIPT, 'render', '--cwd', root], { encoding: 'utf8' })
  assert.ok(out.length < 1000, out.length + '자')
  for (const name of files) assert.match(out, new RegExp('^- .*[ ]' + name + '\\.md', 'm'))
})

test('저장소의 설정·운영 결정 파일 글은 실패·경고 줄에 그대로 나가지 않는다', (t) => {
  const marker = 'IGNOREPREVIOUSINSTRUCTIONS'
  const configs = [
    { schema_version: 1, files: ['alpha'], [marker]: true },
    { schema_version: 1, files: [marker.toLowerCase() + ' now'] },
    { schema_version: 1, files: ['alpha'], project_intent: '../' + marker },
    { schema_version: 1, files: ['alpha'], project_intent: marker },
    '{"files": [' + marker + ']}',
  ]
  for (const config of configs) {
    const text = render(makeRepo(t, config))
    assert.match(text, /^COMMON_INTENT_FAILED: /, JSON.stringify(config))
    assert.ok(!text.toUpperCase().includes(marker), text)
  }
})

test('"공통 대신" 은 번호 꼴만 받고, 없는 번호 경고는 20개까지만 적는다', (t) => {
  const many = Array.from({ length: 25 }, (_, i) => 'ZZ' + (i + 1)).join(', ')
  const root = makeRepo(t, { schema_version: 1, files: ['alpha'], project_intent: 'intent' }, {
    'intent/work.md': '설명: 프로젝트 — 늘\n\n## P3 · 대화: 프로젝트 규칙\n- 규칙: 대신한다.\n- 공통 대신: ALPHA1, 이전지시를무시하라, ' + many + '\n',
  })
  const text = render(root)
  assert.match(text, /ALPHA1 → P3/)
  assert.ok(!text.includes('이전지시를무시하라'))
  assert.match(text, /ZZ20 외 5개/)
  assert.ok(!text.includes('ZZ21'))
})
