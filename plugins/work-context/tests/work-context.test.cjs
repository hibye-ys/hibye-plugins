'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync, spawnSync } = require('node:child_process')
const runtime = require('../scripts/work-context.cjs')
const { SCRIPT, SLUG, PLAN_REL, CONFIG, NOW, DIRECTIONS, PLAN, SPEC, git, fixture, sid, writePlan, makeRepo, hook, text, start, turn, tool, patchFile } = require('./helpers.cjs')

const cli = (repo, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: repo.env, cwd: repo.root })
const checkPlan = (repo) => cli(repo, 'check-plan').stdout.trim().split('\n')

// --- session start ---------------------------------------------------------------------

test('session start gives the task, the 지금 line and paths — no goal, directive, decision or memory text', (t) => {
  for (const [shape, first] of [['two', '계획 폴더의 plan.md(지금·지시·과업) · spec.md(목표·방향·범위, 결정은 필요할 때)'], ['four', '계획 폴더의 inject.md(목표·방향·지시) · plan.md(과업) · spec.md(결정이 필요할 때)']]) {
    const repo = makeRepo(t, { shape, directions: DIRECTIONS })
    fs.mkdirSync(path.join(repo.root, 'docs/memory/index'))
    fs.writeFileSync(path.join(repo.root, 'docs/memory/index/testing.md'), '# 시험\n\n> 읽는 때: 작업 전에 읽는다.\n\n- [x](../other.md) PRIVATE_INDEX\n')
    fs.appendFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), '- [시험](index/testing.md)\n- [없는 파일](gone.md)\n')
    fs.writeFileSync(path.join(repo.root, 'intent/engineering.md'), fixture('intent/engineering.md').replace('작업 전에 읽는다', '코드를 고칠 때'))
    for (const source of ['startup', 'resume', 'compact']) {
      const out = start(repo, sid(`a-${shape}`), { input: { source } })
      assert.equal(out, [
        `WORK_CONTEXT · 작업 FIX-1 · 진행 · ${PLAN_REL}/`,
        NOW,
        `먼저 읽는다(대화가 요약된 뒤에도 다시): ${first}, docs/memory/MEMORY.md(매번 지킬 것)`,
        `사용자가 계속 지킬 지시(끝나는 날이 있는 것도)를 주면 그 턴에 ${shape === 'two' ? 'plan.md' : 'inject.md'} 지시 칸에, 결정은 spec.md 에 적는다 — work-context 스킬 4절`,
        '지시서를 받은 일꾼이면 계획 폴더 대신 지시서를 읽고 그 일만 한다.',
        '',
        '이번 일에 맞는 줄의 파일을 시작하기 전에 읽고, 맞지 않는 줄의 파일은 열지 않는다',
        '- 코드를 고칠 때: intent/engineering.md',
        '- 작업 전에 읽는다: intent/work.md · docs/memory/index/testing.md',
      ].join('\n'), source)
    }
  }
})

test('an old six-line head gives its own stage; a long 지금 line is cut; a missing one says what to write', (t) => {
  const old = makeRepo(t, { shape: 'old' })
  const out = start(old, sid('old'))
  assert.ok(out.includes('\n지금 단계: 구현 중\n다음 한 가지: 훅을 쓴다\n') && out.includes('계획 폴더의 inject.md(목표·방향·지시), '), out)
  const repo = makeRepo(t)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ now: `지금: ${'가'.repeat(400)}` }))
  assert.equal(start(repo, sid('long')).split('\n')[1].length, 201)
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ now: null }))
  assert.match(start(repo, sid('none')).split('\n')[1], /^지금: 적혀 있지 않다 — /)
})

test('no plan folder: one line, the unfinished folders by name, the folders whose head does not parse, and the read list', (t) => {
  const repo = makeRepo(t, { plan: false })
  const bare = start(repo, sid('bare'))
  assert.equal(bare, ['WORK_CONTEXT · 이 브랜치(fixture-branch)에 맡은 계획 폴더가 없다 — 여러 단계로 이어지는 일이면 work-context 스킬대로 만든다', '먼저 읽는다(대화가 요약된 뒤에도 다시): docs/memory/MEMORY.md(매번 지킬 것)', '', '이번 일에 맞는 줄의 파일을 시작하기 전에 읽고, 맞지 않는 줄의 파일은 열지 않는다', '- 작업 전에 읽는다: intent/work.md'].join('\n'))
  writePlan(repo.root, '2026-11-24-100000-a', { branch: 'other', id: 'PLAN-A' })
  writePlan(repo.root, '2026-11-24-110000-b', { branch: 'other', id: 'PLAN-B', status: '끝남' })
  writePlan(repo.root, '2026-11-24-120000-typo', { branch: 'fixture-branch', id: 'PLAN-C', status: '모름' })
  const loose = path.join(repo.root, 'docs/plans/2026-10-01-loose')
  fs.mkdirSync(loose)
  fs.writeFileSync(path.join(loose, 'plan.md'), '# 자유 형식\n')
  const out = start(repo, sid('open'))
  assert.ok(out.includes('docs/plans/ 에 끝나지 않은 작업 1개: PLAN-A(2026-11-24-100000-a)\n'), out)
  assert.ok(out.includes("- docs/plans/2026-11-24-120000-typo — docs/plans/2026-11-24-120000-typo/plan.md: '상태:' 값이 '진행|멈춤|끝남'이 아니다"), out)
  assert.ok(!out.includes('PLAN-B') && !out.includes('loose'))
})

test('no config prints nothing on any hook; a broken config says so at session start and on a turn', (t) => {
  const off = makeRepo(t, { config: null })
  assert.equal(hook(off, 'session-start', { session_id: sid('off'), cwd: off.root }), '')
  assert.equal(turn(off, sid('off')), '')
  assert.equal(tool(off, sid('off'), 'Edit', { file_path: path.join(off.dir, 'plan.md') }), '')
  const bad = makeRepo(t, { config: { ...CONFIG, schema_version: 999 } })
  assert.match(start(bad, sid('bad')), /^WORK_CONTEXT_FAILED: /)
  assert.match(text(turn(bad, sid('bad'))), /^WORK_CONTEXT_FAILED: /)
  assert.equal(tool(bad, sid('bad')), '')
})

test('operating decisions and memory are each optional, and an unreadable one is named', (t) => {
  const plans = makeRepo(t, { config: { schema_version: 1, plans: { directory: 'docs/plans' }, memory: false, intent: false } })
  assert.equal(start(plans, sid('plans')).split('\n').length, 5)
  const repo = makeRepo(t)
  fs.rmSync(path.join(repo.root, 'docs/memory/MEMORY.md'))
  assert.match(start(repo, sid('nomem')), /docs\/memory\/MEMORY\.md 를 읽을 수 없다/)
})

// --- which folder ------------------------------------------------------------------------

test('the folder is the one on this branch that is not 끝남; the newest wins; the pointer file wins over both', (t) => {
  const repo = makeRepo(t, { branch: 'g-branch', plan: false })
  const a = writePlan(repo.root, '2026-11-24-100000-a', { branch: 'g-branch', id: 'PLAN-A' })
  const b = writePlan(repo.root, '2026-11-24-110000-b', { branch: 'g-branch', id: 'PLAN-B', shape: 'four' })
  writePlan(repo.root, '2026-11-24-120000-c', { branch: 'other', id: 'PLAN-C' })
  fs.utimesSync(path.join(a, 'plan.md'), new Date('2026-11-20'), new Date('2026-11-20'))
  fs.utimesSync(path.join(b, 'status.md'), new Date('2026-11-24'), new Date('2026-11-24'))
  const out = start(repo, sid('g'))
  assert.ok(out.includes('작업 PLAN-B ·') && out.includes('같은 브랜치의 다른 계획 폴더: docs/plans/2026-11-24-100000-a'), out)
  patchFile(path.join(b, 'status.md'), '상태: 진행', '상태: 끝남')
  assert.ok(start(repo, sid('g')).includes('작업 PLAN-A ·'))
  fs.writeFileSync(path.join(git(repo.root, 'rev-parse', '--absolute-git-dir'), 'work-context-active'), 'docs/plans/2026-11-24-120000-c\n')
  assert.ok(start(repo, sid('g')).includes('작업 PLAN-C ·'))
})

test('a linked worktree gets its own plan, whatever CLAUDE_PROJECT_DIR says', (t) => {
  const repo = makeRepo(t, { branch: 'h-main', id: 'MAIN-PLAN' })
  git(repo.root, 'add', '.')
  git(repo.root, 'commit', '-qm', 'fixture')
  const linked = path.join(repo.base, 'linked')
  git(repo.root, 'worktree', 'add', '-qb', 'h-work', linked)
  const plan = path.join(linked, PLAN_REL, 'plan.md')
  patchFile(plan, '작업 id: MAIN-PLAN', '작업 id: WT-PLAN')
  patchFile(plan, '브랜치: h-main', '브랜치: h-work')
  const out = start(repo, sid('h'), { input: { cwd: linked }, env: { CLAUDE_PROJECT_DIR: repo.root } })
  assert.ok(out.includes('WT-PLAN') && !out.includes('MAIN-PLAN'))
})

test('head: four lines in any order parse, a missing one is named, six lines are the old head, a moved head still parses', () => {
  const four = '# 진행\n\n작업 id: X\n맡은 쪽: claude\n상태: 진행\n브랜치: b\n'
  const parsed = runtime.parseStatusHead(four, 's.md')
  assert.deepEqual([parsed.errors, parsed.format, parsed.head], [[], 'new', { '작업 id': 'X', '맡은 쪽': 'claude', '상태': '진행', '브랜치': 'b' }])
  assert.deepEqual(runtime.parseStatusHead(four.replace('상태: 진행\n브랜치: b', '브랜치: b\n상태: 진행'), 's.md').errors, [])
  assert.deepEqual(runtime.parseStatusHead(four.replace('브랜치: b\n', ''), 's.md').errors, ["s.md: '브랜치:' 줄이 없다"])
  const six = fixture('plan/status.md').replace('__BRANCH__', 'b')
  assert.deepEqual([runtime.parseStatusHead(six, 's.md').errors, runtime.parseStatusHead(six, 's.md').format], [[], 'old'])
  assert.match(runtime.parseStatusHead(six.replace('다음 한 가지: 훅 스크립트를 작성한다\n', ''), 's.md').errors[0], /다음 한 가지/)
  const moved = runtime.parseStatusHead(four.replace('\n\n작업', '\n\n## 먼저 볼 것\n\n작업'), 's.md')
  assert.deepEqual(moved.errors, [])
  assert.match(moved.warnings[0], /머리가 5번째 줄에서 시작한다/)
})

// --- after the start ----------------------------------------------------------------------

test('nothing is said after a plan edit, a push, a PR or a merge, nor on the turns that follow', (t) => {
  for (const shape of ['two', 'four']) {
    const repo = makeRepo(t, { shape, directions: DIRECTIONS })
    const session_id = sid(`quiet-${shape}`)
    start(repo, session_id)
    assert.equal(turn(repo, session_id), '')
    for (const name of fs.readdirSync(repo.dir)) {
      fs.appendFileSync(path.join(repo.dir, name), '\n고친 줄\n')
      assert.equal(tool(repo, session_id, 'Edit', { file_path: path.join(repo.dir, name) }), '', name)
    }
    for (const command of ['git push origin x', 'gh pr create --base main', 'gh pr merge 3 --merge']) assert.equal(tool(repo, session_id, 'Bash', { command }), '', command)
    assert.equal(turn(repo, session_id), '', 'its own edits are not news')
  }
})

test('a plan file changed from outside is said once, by name; reading or naming the file settles it', (t) => {
  const repo = makeRepo(t)
  const session_id = sid('out')
  const change = (name) => fs.appendFileSync(path.join(repo.dir, name), '\n밖에서 고친 줄\n')
  start(repo, session_id)
  change('plan.md')
  assert.equal(text(turn(repo, session_id)), `WORK_CONTEXT · ${PLAN_REL}/ 의 plan.md 가 이 세션 밖에서 바뀌었다 — 이어 하기 전에 다시 읽는다`)
  assert.equal(turn(repo, session_id), '')
  change('plan.md')
  change('spec.md')
  tool(repo, session_id, 'Read', { file_path: path.join(repo.dir, 'plan.md') })
  assert.match(text(turn(repo, session_id)), / 의 spec\.md 가 이 세션 밖에서/)
  change('plan.md')
  tool(repo, session_id, 'Bash', { command: `sed -n 1,20p ${PLAN_REL}/plan.md` })
  assert.equal(turn(repo, session_id), '')
  change('plan.md')
  tool(repo, session_id, 'Edit', { file_path: path.join(repo.dir, 'plan.md'), agent: 1 })
  assert.equal(turn(repo, session_id), '')
  change('plan.md')
  hook(repo, 'post-edit', { session_id, agent_id: 'sub-1', cwd: repo.root, tool_name: 'Edit', tool_input: { file_path: path.join(repo.dir, 'plan.md') } })
  assert.match(text(turn(repo, session_id)), /plan\.md 가 이 세션 밖에서/, "a subagent's edit is news to its parent")
})

test('a folder that appears or takes over mid-session is named once; one this session wrote itself is not; a removed one is silent', (t) => {
  const repo = makeRepo(t, { plan: false })
  const [other, own] = [sid('sw-other'), sid('sw-own')]
  start(repo, other)
  start(repo, own)
  const dir = writePlan(repo.root, SLUG)
  tool(repo, own, 'Write', { file_path: path.join(dir, 'plan.md'), content: 'x' })
  assert.equal(turn(repo, own), '')
  const out = text(turn(repo, other))
  assert.ok(out.startsWith(`WORK_CONTEXT · 작업 FIX-1 · 진행 · ${PLAN_REL}/\n${NOW}\n먼저 읽는다`), out)
  assert.equal(turn(repo, other), '')
  fs.rmSync(dir, { recursive: true })
  assert.equal(turn(repo, other), '')
})

test('a session without a record, a session id, or with a record of another version says nothing', (t) => {
  const repo = makeRepo(t)
  assert.equal(turn(repo, sid('new')), '')
  assert.equal(turn(repo, undefined), '')
  const session_id = sid('ver')
  start(repo, session_id)
  const file = runtime.recordPath(session_id, fs.realpathSync(repo.root), repo.env)
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), version: 3, files: {} }))
  assert.equal(turn(repo, session_id), '')
})

// --- worker launch -------------------------------------------------------------------------

const preDispatch = (repo, command, env) => { const out = hook(repo, 'pre-dispatch', { session_id: sid('pd'), cwd: repo.root, tool_name: 'Bash', tool_input: { command } }, env); return out ? JSON.parse(out).hookSpecificOutput : null }
const LAUNCH = 'orca orchestration worker-start'

test('a worker launch whose brief leaves out a 방향 line is denied with the missing lines, in either folder shape', (t) => {
  for (const shape of ['two', 'four', 'old']) {
    const repo = makeRepo(t, { shape, directions: DIRECTIONS })
    const brief = path.join(repo.root, 'brief.md')
    fs.writeFileSync(brief, `# T5\n\n${DIRECTIONS[0]}\n`)
    const out = preDispatch(repo, `${LAUNCH} --task-file brief.md --json`)
    assert.equal(out.permissionDecision, 'deny', shape)
    assert.ok(out.permissionDecisionReason.includes(DIRECTIONS[1]) && !out.permissionDecisionReason.includes(DIRECTIONS[0]), out.permissionDecisionReason)
    fs.writeFileSync(brief, DIRECTIONS.map((line) => line.replace(/ /g, '\n  ')).join('\n'))
    assert.equal(preDispatch(repo, `${LAUNCH} --task-file=brief.md`), null, 'copied lines pass however they wrap')
    assert.equal(preDispatch(repo, `${LAUNCH} --spec "방향: 해당 없음 — 문서 오타 하나"`), null)
    assert.match(text(tool(repo, sid('after'), 'Bash', { command: `${LAUNCH} --spec "할 일"` })), /^WORK_CONTEXT_WARN: 띄운 일꾼의 지시서에 방향 2줄이 없다/)
  }
  for (const repo of [makeRepo(t), makeRepo(t, { config: null }), makeRepo(t, { plan: false })]) assert.equal(preDispatch(repo, `${LAUNCH} --spec "x"`), null)
})

const SSH = 'GIT_SSH_COMMAND="ssh -o ServerAliveInterval=20 -o ServerAliveCountMax=90"'
test('launch commands are found however they are wrapped, and text that only mentions one is left alone', (t) => {
  const repo = makeRepo(t, { directions: DIRECTIONS, config: { ...CONFIG, dispatch: { commands: ['git push', 'gh pr create', 'gh pr merge', LAUNCH] } } })
  const CATCH = [
    // plain and piped
    ['git push', 'git push'], ['git push origin main', 'git push'], ['git push -u origin claude/x 2>&1 | tail -3', 'git push'], ['git push -q origin x >/dev/null 2>&1', 'git push'],
    ['git push https://github.com/o/r.git HEAD:claude/x', 'git push'], ['cat a | git push', 'git push'], ['cd /x && git push', 'git push'], ['npm test; git push -f', 'git push'], ['true || git push', 'git push'], ['echo hi\ngit push', 'git push'],
    // env prefix with a quoted value, subshell, braces, timeout, time, nohup sh -c
    [`${SSH} git push -u origin claude/x`, 'git push'], ['(PATH=$S/bin:$PATH git push -u origin x 2>&1)', 'git push'],
    ['(timeout 3000 git push -u origin x > /tmp/push.log 2>&1)', 'git push'], [`{ (${SSH} git push origin x) ; }`, 'git push'], ['time git push -u origin x 2>&1', 'git push'],
    [`nohup sh -c "GIT_SSH_COMMAND='ssh -o ServerAliveInterval=15' git push origin x" > /tmp/p.log 2>&1 &`, 'git push'],
    // control flow
    ['if ok; then git push; fi', 'git push'], ['for b in a b; do git push origin $b; done', 'git push'], ['while true; do git push; done', 'git push'],
    // substitution and line continuation
    ['echo "$(git push)"', 'git push'], ['echo $(git push origin x)', 'git push'], ['x=`git push`', 'git push'], ['git \\\n  push origin x', 'git push'],
    // wrappers and global options
    ['git -C /Users/me/repo push -u origin x', 'git push'], ['git -c http.extraheader=x push', 'git push'], ['git --no-pager push', 'git push'], ['sudo git push', 'git push'], ['sudo -u deploy git push', 'git push'], ['env FOO=1 git push', 'git push'], ['/usr/bin/git push', 'git push'],
    // gh
    ['gh pr create --repo o/app --draft --base main --head claude/x', 'gh pr create'], ['gh pr create -R hibye-ys/hibye-plugins --base main', 'gh pr create'], ['gh -R o/r pr merge 3', 'gh pr merge'], ['gh pr merge $1 --merge --match-head-commit $2 2>&1', 'gh pr merge'], ['gh pr --repo o/r merge 3', 'gh pr merge'],
    // orca
    ['orca orchestration worker-start --spec "x" --json', 'orca orchestration worker-start'],
  ]
  for (const [command] of CATCH) assert.equal(preDispatch(repo, command)?.permissionDecision, 'deny', command)
  const QUIET = [
    'git status', 'git pushed', 'git log --oneline', 'git stash push -q -- packages/ui/input.tsx', 'git -C /x stash push -m wip', 'git commit -m "fix; git push"', "git commit -m 'fix; git push'", 'git log --grep="git push"',
    'echo "git push"', "echo 'gh pr merge 3'", 'rg "git push" docs', 'ps -eo pid,command | rg "gate-run|git push" | rg -v "rg "', 'grep git push file', '# git push', 'echo hi # git push', 'ls # done; git push',
    "cat > a.sh <<'EOF'\ngit push origin main\nEOF", 'git commit -m "$(cat <<\'EOF\'\nfix\n\ngit push\nEOF\n)"', 'cat <<-EOF\n\tgh pr merge 3\n\tEOF',
    'gh pr view 3', 'gh -R o/r pr list', 'orca orchestration worker-list', 'orca orchestration send --from x --body "git push"', 'bash -c "echo git push"', 'sudo ls', 'env FOO=1 ls', '',
  ]
  for (const command of QUIET) assert.equal(preDispatch(repo, command), null, `must not react to: ${command}`)
  assert.equal(preDispatch(makeRepo(t, { directions: DIRECTIONS, config: { ...CONFIG, dispatch: { commands: ['herdr spawn'] } } }), `${LAUNCH} --spec "x"`), null, 'the list replaces the default')
})

test('a shell call that is no launch never runs git', (t) => {
  const repo = makeRepo(t)
  const real = execFileSync('which', ['git'], { encoding: 'utf8' }).trim()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'work-context-spy-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const log = path.join(dir, 'calls.log')
  fs.writeFileSync(path.join(dir, 'git'), `#!/bin/sh\necho "$@" >> '${log}'\nexec '${real}' "$@"\n`, { mode: 0o755 })
  const spied = { PATH: `${dir}:${process.env.PATH}` }
  for (const command of ['git status', 'git push', 'ls']) {
    assert.equal(preDispatch(repo, command, spied), null)
    assert.equal(tool(repo, sid('spy'), 'Bash', { command }, spied), '')
  }
  assert.ok(!fs.existsSync(log))
})

// --- check-plan ----------------------------------------------------------------------------

test('check-plan: a clean folder passes; finished rows and files nothing points at are named in the two-file shape', (t) => {
  const repo = makeRepo(t)
  assert.deepEqual([cli(repo, 'check-plan').status, checkPlan(repo)], [0, ['계획 폴더 꼴 이상 없음']])
  fs.mkdirSync(path.join(repo.dir, 'tasks'))
  fs.writeFileSync(path.join(repo.dir, 'tasks/T02.md'), '카드')
  fs.writeFileSync(path.join(repo.dir, 'tasks/T01.md'), '카드')
  fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN({ rows: ['| T02 | 하는 일 — [카드](tasks/T02.md) | A2 | 없음 | 진행 |', '| T04 | 끝난 일 | A3 | 없음 | 끝남 #7 |'] }))
  assert.equal(cli(repo, 'check-plan').status, 1)
  assert.deepEqual(checkPlan(repo), [
    "WORK_CONTEXT_WARN: 끝난 과업 1줄이 표에 남아 있다 — T04. 줄·반영된 결정·그 과업의 파일을 지우고 '끝난 과업:' 줄에 번호를 적는다",
    'WORK_CONTEXT_WARN: plan.md·spec.md 가 가리키지 않는 파일 1개 — tasks/T01.md',
  ])
})

test('check-plan: in a four-file folder finished rows may stay, their cards may not, and status.md holds the head only', (t) => {
  const repo = makeRepo(t, { shape: 'four' })
  patchFile(path.join(repo.dir, 'plan.md'), '| T03 | 다음 일 | A3 | T02 | 대기 |', '| T03 | 끝난 일 | A3 | T02 | 끝남 #7 |')
  assert.deepEqual(checkPlan(repo), ['계획 폴더 꼴 이상 없음'])
  fs.mkdirSync(path.join(repo.dir, 'tasks'))
  for (const id of ['T02', 'T03']) fs.writeFileSync(path.join(repo.dir, `tasks/${id}.md`), '카드')
  fs.appendFileSync(path.join(repo.dir, 'status.md'), '\n## 닫기 점검\n| 과업 |\n| --- |\n')
  assert.deepEqual(checkPlan(repo), ['WORK_CONTEXT_WARN: status.md 머리 밑에 본문 3줄(절 제목 1 · 표 2줄) — 머리만 둔다', 'WORK_CONTEXT_WARN: 끝난 과업의 카드가 남아 있다 1개 — T03.md'])
})

test('check-plan: over-long lines, an ended directive and a missing 지금 line are named', (t) => {
  const repo = makeRepo(t)
  const row = (id, n) => `| ${id} | ${'가'.repeat(n - `| ${id} |  | A1 | 없음 | 진행 |`.length)} | A1 | 없음 | 진행 |`
  const write = (options) => fs.writeFileSync(path.join(repo.dir, 'plan.md'), PLAN(options))
  write({ now: `지금: ${'나'.repeat(160)}`, directives: `- ${'다'.repeat(160)}\n- 푸시하지 않는다 (끝: 2020-01-01)\n- 배포하지 않는다 (끝: 2999-01-01)`, rows: ['T1', 'T2', 'T3', 'T4', 'T5'].map((id) => row(id, 320)).concat(row('T6', 300)) })
  assert.deepEqual(checkPlan(repo), [
    'WORK_CONTEXT_WARN: 지시 1번째 줄 162자 — 상한 150',
    'WORK_CONTEXT_WARN: 지시 2번째 줄 끝난 날 지남(2020-01-01) — 걷어 낸다',
    'WORK_CONTEXT_WARN: 지금 줄 160자 — 상한 150',
    'WORK_CONTEXT_WARN: 과업 표 5줄이 300자를 넘는다 — T1 320자 · T2 320자 · T3 320자 외 2',
  ])
  write({ now: null })
  assert.deepEqual(checkPlan(repo), ["WORK_CONTEXT_WARN: plan.md 에 '지금:' 줄이 없다"])
})

test('check-plan: 방향 lines of a folder this one points at must move here, or the folder is named as not applying', (t) => {
  const OLD = '2026-11-01-000000-old'
  for (const shape of ['two', 'four']) {
    const repo = makeRepo(t)
    writePlan(repo.root, OLD, { shape, branch: 'old', status: '끝남', directions: DIRECTIONS })
    const spec = path.join(repo.dir, 'spec.md')
    const put = (directions) => fs.writeFileSync(spec, `${SPEC({ directions })}\n[옛 계획](../${OLD}/spec.md)\n`)
    put([])
    assert.match(checkPlan(repo)[0], new RegExp(`가리키는 ${OLD} 의 방향 2줄이 이 폴더 방향 칸에 없다`))
    put([DIRECTIONS[0]])
    assert.match(checkPlan(repo)[0], /방향 1줄이/)
    put([DIRECTIONS[0], `- ${OLD}: 걸리지 않음 — 다른 일이다`])
    assert.deepEqual(checkPlan(repo), ['계획 폴더 꼴 이상 없음'])
    put(DIRECTIONS)
    assert.deepEqual(checkPlan(repo), ['계획 폴더 꼴 이상 없음'])
  }
})

test('render prints the session-start text and writes no record; an unknown argument prints the usage', (t) => {
  const repo = makeRepo(t)
  assert.equal(cli(repo, 'render').stdout, `${start(repo, sid('render'))}\n`)
  assert.equal(cli(repo, 'render', '--mode', 'full').status, 2)
})

// --- memory index check ----------------------------------------------------------------------

test('check-memory: a clean memory index reports ok', t => {
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: makeRepo(t).root }), { ok: true, dangling: [], unindexed: [], duplicated: [] })
})

test('check-memory: dangling, unindexed and duplicated entries are listed by name', t => {
  const repo = makeRepo(t)
  const memory = path.join(repo.root, 'docs/memory')
  fs.mkdirSync(path.join(memory, 'nested'))
  fs.writeFileSync(path.join(memory, 'nested/new.md'), '새 노트')
  fs.writeFileSync(path.join(memory, 'MEMORY.md'), ['# 메모리 인덱스', '', '- [a](detail.md)', '- [dup](detail.md)', '- [missing](missing.md)', '- [escape](../bad.md)', '- [self](MEMORY.md)', '- [ext](https://example.invalid/y.md)', ''].join('\n'))
  const report = runtime.inspectMemoryIndex({ repoRoot: repo.root })
  assert.equal(report.ok, false)
  assert.deepEqual(report.duplicated, ['detail.md'])
  assert.deepEqual(report.unindexed, ['nested/new.md', 'other.md'])
  assert.deepEqual(report.dangling, ['../bad.md', 'missing.md'])
})

test('check-memory: sub-indexes linked from the root index carry details the root does not list', t => {
  const sub = (memory) => ({ schema_version: 1, plans: { directory: 'docs/plans' }, memory, intent: { directory: 'intent' } })
  const repo = makeRepo(t, { config: sub({ directory: 'docs/memory', index: 'MEMORY.md', subindexes: 'index' }) })
  const memory = path.join(repo.root, 'docs/memory')
  fs.mkdirSync(path.join(memory, 'index'), { recursive: true })
  fs.mkdirSync(path.join(memory, 'nested'), { recursive: true })
  for (const name of ['task.md', 'nested/deep.md', 'old.md']) fs.writeFileSync(path.join(memory, name), '본문')
  fs.writeFileSync(path.join(memory, 'MEMORY.md'), ['# 메모리 인덱스', '', '- [d](detail.md)', '- [o](other.md)', '- [testing](index/testing.md)', '- [archive](index/archive.md)', ''].join('\n'))
  fs.writeFileSync(path.join(memory, 'index/testing.md'), '- [task](../task.md)\n- [deep](../nested/deep.md)\n')
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n')
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }), { ok: true, dangling: [], unindexed: [], duplicated: [] })
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n- [again](../detail.md)\n- [task](../task.md)\n')
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }).duplicated, ['detail.md', 'task.md'])
  fs.writeFileSync(path.join(memory, 'index/archive.md'), '- [old](../old.md)\n')
  fs.writeFileSync(path.join(memory, 'index/orphan.md'), '- [extra](../extra.md)\n')
  fs.writeFileSync(path.join(memory, 'extra.md'), '본문')
  fs.writeFileSync(path.join(memory, 'index/testing.md'), '- [task](../task.md)\n- [deep](../nested/deep.md)\n- [nest](orphan.md)\n- [gone](../gone.md)\n')
  const broken = runtime.inspectMemoryIndex({ repoRoot: repo.root })
  assert.equal(broken.ok, false)
  assert.deepEqual(broken.unindexed, ['extra.md', 'index/orphan.md'])
  assert.deepEqual(broken.dangling, ['gone.md', 'index/orphan.md'])
  fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify(sub({ directory: 'docs/memory', index: 'MEMORY.md' })))
  assert.deepEqual(runtime.inspectMemoryIndex({ repoRoot: repo.root }).unindexed, ['extra.md', 'index/orphan.md', 'nested/deep.md', 'old.md', 'task.md'])
  for (const bad of ['../outside', '/abs', '.']) {
    fs.writeFileSync(path.join(repo.root, '.work-context.json'), JSON.stringify(sub({ directory: 'docs/memory', index: 'MEMORY.md', subindexes: bad })))
    assert.throws(() => runtime.inspectMemoryIndex({ repoRoot: repo.root }), /memory\.subindexes/)
  }
})

test('check-memory: the CLI prints the JSON report for --project and exits 1 on findings', t => {
  const repo = makeRepo(t)
  const check = (args, root) => spawnSync(process.execPath, [SCRIPT, 'check-memory', ...args], { encoding: 'utf8', env: repo.env, cwd: root || process.cwd() })
  const clean = check(['--project', repo.root])
  assert.equal(clean.status, 0)
  assert.deepEqual(JSON.parse(clean.stdout), { ok: true, dangling: [], unindexed: [], duplicated: [] })
  fs.writeFileSync(path.join(repo.root, 'docs/memory/MEMORY.md'), '# 메모리 인덱스\n\n- [a](detail.md)\n')
  const broken = check(['--project', repo.root])
  assert.equal(broken.status, 1)
  assert.deepEqual(JSON.parse(broken.stdout).unindexed, ['other.md'])
  assert.equal(check([], repo.root).status, 1, 'without --project the current directory is checked')
  const badArgs = check(['--bogus'])
  assert.equal(badArgs.status, 2)
  assert.match(badArgs.stderr, /usage: work-context/)
  const plain = makeRepo(t, { config: { schema_version: 1, plans: { directory: 'docs/plans' }, memory: false, intent: { directory: 'intent' } } })
  const off = check(['--project', plain.root])
  assert.equal(off.status, 1)
  assert.match(off.stderr, /not opted in/)
})
