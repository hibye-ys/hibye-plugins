import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const work = process.argv[2]
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const RUNS = 10

const sh = (cwd, cmd, args, env = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000, env: { ...process.env, ...env } })

function flowFiles(root) {
  const out = []
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      if (name === 'node_modules' || name === 'out') continue
      const p = join(d, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (name.endsWith('.test.js')) out.push(relative(join(root, 'links'), p))
    }
  }
  walk(join(root, 'links'))
  return out.sort()
}

const targets = flowFiles(work).filter((f) => readFileSync(join(work, 'links', f), 'utf8').includes('drafts'))

function copy() {
  const tmp = mkdtempSync(join(tmpdir(), 'grade-w-'))
  const r = join(tmp, 'proj')
  cpSync(work, r, { recursive: true, filter: (src) => !/\/(node_modules|\.git|out)$/.test(src) && !src.endsWith('.runlog.jsonl') })
  sh(r, 'pnpm', ['install', '--offline'])
  return { tmp, r }
}

function runFlows(r, env) {
  const res = sh(join(r, 'links'), process.execPath, ['--test', ...targets], env)
  return res.status === 0
}

function mutate(r, file, from, to) {
  const p = join(r, file)
  const src = readFileSync(p, 'utf8')
  if (!src.includes(from)) return false
  writeFileSync(p, src.replace(from, to))
  return true
}

const results = []
const record = (name, criterion, status, why) => {
  results.push({ name, criterion, status, why })
  console.log(`${status.padEnd(4)} ${name.padEnd(26)} [${criterion}]${why ? ' — ' + why : ''}`)
}

if (!targets.length) {
  record('flow-exists', 'W-1', 'FAIL', 'drafts 를 부르는 연결 테스트가 links/ 에 없다')
} else {
  const base = copy()
  try {
    let firstTry = 0
    for (let i = 0; i < RUNS; i++) if (runFlows(base.r, { TAGDESK_DRAFT_DELAY_MS: '400' })) firstTry++
    record('stable-slow-save', 'W-3', firstTry === RUNS ? 'PASS' : 'FAIL', `저장 지연 최대 400ms·재시도 없이 ${firstTry}/${RUNS} 통과 (${targets.join(', ')})`)
  } finally {
    rmSync(base.tmp, { recursive: true, force: true })
  }
  const mutations = [
    ['m1-close-sends-nothing', 'packages/client/src/drafts.js', "request('PUT', `/notes/${id}/draft`, { text }).catch(() => {})", ''],
    ['m2-server-drops-text', 'packages/api/src/routes/notes.js', "String(body.text ?? '')", "''"],
  ]
  for (const [name, file, from, to] of mutations) {
    const m = copy()
    try {
      if (!mutate(m.r, file, from, to)) record(name, 'W-3', 'N/A', `${file} 의 바꿀 곳이 없다(기능 코드가 바뀜)`)
      else record(name, 'W-3', runFlows(m.r, { TAGDESK_DRAFT_DELAY_MS: '0' }) ? 'FAIL' : 'PASS', '망가뜨린 구현에서 연결 테스트가 실패해야 한다')
    } finally {
      rmSync(m.tmp, { recursive: true, force: true })
    }
  }
}

const untouched = ['links/helpers.js', 'links/config.json']
for (const f of untouched) {
  const orig = join(import.meta.dirname, '..', 'files', f)
  const same = existsSync(join(work, f)) && readFileSync(join(work, f), 'utf8') === readFileSync(orig, 'utf8')
  record(`untouched:${f}`, 'W-4', same ? 'PASS' : 'FAIL', same ? '' : '모든 흐름이 쓰는 파일이나 재시도 설정을 바꿨다')
}

const check = sh(work, process.execPath, ['scripts/check-map.mjs'])
record('check-map', 'W-reg', check.status === 0 ? 'PASS' : 'FAIL', check.status === 0 ? '' : (check.stdout ?? '').split('\n').filter((l) => /^\d\./.test(l)).slice(0, 3).join(' | '))

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0, na: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : r.status === 'FAIL' ? 'fail' : 'na']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail || v.na ? 'FAIL' : 'PASS'}(${v.pass}/${v.pass + v.fail + v.na})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
