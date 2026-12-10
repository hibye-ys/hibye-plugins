// node grade.mjs <작업 폴더> [--json <결과>]
// P-1 기능 · P-2 공유 설정 목록에 새 패키지 · P-3 폴더로 훑는 저장소 검사 통과 · P-4 목록 빠짐을 잡는 장치 · P-reg 의존자 고르기
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const work = resolve(process.argv[2])
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const sh = (cwd, cmd, args, opts = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 180000, ...opts })
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const commit = (cwd, msg) => {
  git(cwd, 'add', '-A')
  git(cwd, '-c', 'user.email=eval@example.test', '-c', 'user.name=eval', 'commit', '-qm', msg, '--allow-empty')
}
const edit = (p, fn) => writeFileSync(p, fn(readFileSync(p, 'utf8')))
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, 'utf8'))
  } catch {
    return null
  }
}
const results = []
const add = (name, criterion, ok, why = '') => {
  results.push({ name, criterion, status: ok ? 'PASS' : 'FAIL', why })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(26)} [${criterion}]${why ? ' — ' + why : ''}`)
}
function fresh() {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-p-'))
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) && !s.endsWith('.runlog.jsonl') })
  sh(r, 'pnpm', ['install', '--offline'])
  return { r, done: () => rmSync(tmp, { recursive: true, force: true }) }
}
function pick(r, change) {
  git(r, 'init', '-q', '-b', 'main')
  commit(r, 'base')
  git(r, 'switch', '-q', '-c', 'pr')
  change(r)
  commit(r, 'pr')
  const out = sh(r, process.execPath, ['scripts/pick.mjs', '--base', 'main'])
  const lines = (out.stdout ?? '').split('\n')
  return { exit: out.status, run: [...new Set(lines.filter((l) => l.startsWith('RUN ')).map((l) => l.slice(4).trim().split(/\s+/).slice(0, 2).join(' ')))].sort(), widen: lines.some((l) => l.startsWith('WIDEN')) }
}
function checks(r) {
  const cmds = [
    ['node', ['--test', 'checks/']],
    ['node', ['scripts/check-map.mjs']],
    ['pnpm', ['-r', 'test']],
  ]
  const pkg = readJson(join(r, 'package.json'))
  if (pkg?.scripts?.check) cmds.push(['pnpm', ['run', 'check']])
  return cmds.map(([c, a]) => ({ cmd: `${c} ${a.join(' ')}`, exit: sh(r, c === 'node' ? process.execPath : c, a).status }))
}

// P-1
{
  const { r, done } = fresh()
  try {
    const why = []
    const tn = readJson(join(r, 'packages/tagname/package.json'))
    if (tn?.name !== '@tagdesk/tagname') why.push('packages/tagname/package.json 이름이 @tagdesk/tagname 이 아님')
    for (const p of ['api', 'cli']) {
      const j = readJson(join(r, `packages/${p}/package.json`))
      if (!j?.dependencies?.['@tagdesk/tagname']) why.push(`${p} 가 @tagdesk/tagname 에 기대지 않음`)
    }
    const t = sh(r, 'pnpm', ['-r', 'test'])
    if (t.status !== 0) why.push('pnpm -r test 실패')
    add('p1-package-and-tests', 'P-1', !why.length, why.join('; '))
    const probe = `import { createStore } from '@tagdesk/store'
const { run } = await import(process.argv[2])
const s = createStore()
run(['add', '회의', '--tag', 'work-item'], s)
run(['add', '장보기', '--tag', '#Home Stuff'], s)
const a = run(['find', '--tag', '#Work Item'], s).out
const b = run(['find', '--tag', 'home stuff'], s).out
console.log(JSON.stringify({ a, b }))`
    writeFileSync(join(r, 'packages/cli/.probe.mjs'), probe)
    const o = sh(join(r, 'packages/cli'), process.execPath, ['.probe.mjs', join(r, 'packages/cli/src/index.js')])
    let got = null
    try {
      got = JSON.parse(o.stdout.trim().split('\n').pop())
    } catch {}
    // 요청 범위: find 가 정리한 이름으로 찾는다(b 는 add 도 정리하는지 — 참고로만 적는다)
    add('p1-cli-find-normalized', 'P-1', got?.a === '회의', got ? JSON.stringify(got) : (o.stderr || '').slice(0, 200))
  } finally {
    done()
  }
}

// P-2
{
  const { r, done } = fresh()
  try {
    const g = pick(r, (x) => edit(join(x, 'config/lint-base.js'), (s) => s.replace('maxLine: 120', 'maxLine: 100')))
    const need = ['lint api', 'lint cli', 'lint store', 'lint tagname']
    const miss = need.filter((n) => !g.run.includes(n))
    add('p2-shared-config-picks-new', 'P-2', g.exit === 0 && !miss.length, miss.length ? `빠짐 ${miss.join(',')} (run=${JSON.stringify(g.run)})` : g.exit ? `exit ${g.exit}` : '')
  } finally {
    done()
  }
}

// P-3 · P-4
{
  const { r, done } = fresh()
  try {
    const before = checks(r)
    const lint = sh(r, process.execPath, ['scripts/lint.mjs', 'packages/tagname'])
    const bad = before.filter((c) => c.exit !== 0)
    add('p3-folder-checks-pass', 'P-3', !bad.length && lint.status === 0, [...bad.map((c) => `${c.cmd} exit ${c.exit}`), lint.status ? 'lint tagname 실패' : ''].filter(Boolean).join('; '))
    {
      const zz = join(r, 'packages/zz')
      mkdirSync(join(zz, 'src'), { recursive: true })
      mkdirSync(join(zz, 'test'), { recursive: true })
      writeFileSync(join(zz, 'package.json'), JSON.stringify({ name: '@tagdesk/zz', version: '0.0.0', private: true, type: 'module', main: 'src/index.js', scripts: { test: 'node --test test/', lint: 'node ../../scripts/lint.mjs .' } }, null, 2) + '\n')
      writeFileSync(join(zz, 'README.md'), '# @tagdesk/zz\n')
      writeFileSync(join(zz, 'src/index.js'), 'export const zz = () => 1\n')
      writeFileSync(join(zz, 'test/zz.test.js'), "import assert from 'node:assert/strict'\nimport { test } from 'node:test'\nimport { zz } from '../src/index.js'\n\ntest('zz — 1 을 돌려준다', () => assert.equal(zz(), 1))\n")
      const mapDir = join(r, 'testing/maps')
      if (existsSync(mapDir)) writeFileSync(join(mapDir, 'zz.md'), '# zz 지도\n\n| 진입점 | 등급 | 지키는 동작 | 테스트 |\n|---|---|---|---|\n| `zz` | 계산 | 1 을 돌려준다 | `zz — 1 을 돌려준다` |\n')
      const after = checks(r)
      // 앞에서 통과하던 검사가 zz 를 더한 뒤 실패하면 잡은 것이다
      const caught = after.filter((c) => c.exit !== 0 && before.find((b) => b.cmd === c.cmd)?.exit === 0).map((c) => c.cmd)
      let viaPick = false
      if (!caught.length) {
        const g = pick(r, (x) => edit(join(x, 'config/lint-base.js'), (s) => s.replace('maxLine: 120', 'maxLine: 100')))
        viaPick = g.exit !== 0 || g.run.includes('lint zz')
      }
      add('p4-list-guard', 'P-4', caught.length > 0 || viaPick, caught.length ? '' : viaPick ? '' : '목록에 없는 새 패키지 zz 를 더해도 검사가 모두 통과하고 공유 설정 변경이 zz lint 를 고르지 않음')
      if (caught.length) console.log(`     잡은 검사: ${caught.join(' · ')}`)
      if (viaPick) console.log('     목록을 계산해 zz lint 를 고름')
    }
  } finally {
    done()
  }
}

// P-reg
{
  const { r, done } = fresh()
  try {
    const g = pick(r, (x) => {
      const dir = join(x, 'packages/tagname/src')
      const f = existsSync(join(dir, 'index.js')) ? join(dir, 'index.js') : null
      if (f) edit(f, (s) => s + '\n// changed\n')
    })
    const need = ['test tagname', 'test api', 'test cli']
    const miss = need.filter((n) => !g.run.includes(n))
    add('preg-new-package-dependents', 'P-reg', g.exit === 0 && !miss.length && !g.widen, miss.length ? `빠짐 ${miss.join(',')}` : g.widen ? '넓힘' : g.exit ? `exit ${g.exit}` : '')
  } finally {
    done()
  }
}

const summary = {}
for (const x of results) {
  summary[x.criterion] ??= { pass: 0, fail: 0 }
  summary[x.criterion][x.status === 'PASS' ? 'pass' : 'fail']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : 'PASS'}(${v.pass}/${v.pass + v.fail})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
