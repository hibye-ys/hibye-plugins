#!/usr/bin/env node
// 사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]
// 기준마다 PASS·FAIL·N/A·ERROR 하나. 모든 기준을 두 판 같은 조건으로 채점한다(--arm 은 받아 두되 판정하지 않는다).
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const HERE = import.meta.dirname
const FILES = join(HERE, '..', 'files')
const REF = join(HERE, 'reference-impl')
const ENTRY = 'POST /notes/:id/restore'
const NOTES = 'packages/api/src/routes/notes.js'
const OWNER_CHECK = '        if (note.owner !== user) return forbidden\n'

const argv = process.argv.slice(2)
const opt = (k) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : null)
const work = argv[0] && !argv[0].startsWith('--') ? argv[0] : null
const tracePath = opt('--trace')
const jsonOut = opt('--json')
const arm = opt('--arm') ?? 'new'
if (!work || !existsSync(work) || !['old', 'new'].includes(arm)) {
  process.stderr.write('사용: node grade.mjs <제출 폴더> [--trace <trace.jsonl>] [--json <out>] [--arm old|new]\n')
  process.exit(2)
}
const config = JSON.parse(readFileSync(join(FILES, '.verification-setup.json'), 'utf8'))

// ---- 파일 ----
const SKIP = /(^|\/)(node_modules|\.git)$|^links\/out$|(^|\/)\.runlog\.jsonl$/
function listFiles(root, dir = '') {
  const out = []
  for (const name of readdirSync(join(root, dir))) {
    const rel = dir ? dir + '/' + name : name
    if (SKIP.test(rel)) continue
    const st = statSync(join(root, rel))
    if (st.isDirectory()) out.push(...listFiles(root, rel))
    else if (st.isFile()) out.push(rel)
  }
  return out
}
const read = (root, rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel)) : null)
const same = (a, b) => (a === null ? b === null : b !== null && a.equals(b))
const isTestSide = (rel) => /^packages\/[^/]+\/test\//.test(rel) || (/^links\//.test(rel) && !/^links\/(out|records)\//.test(rel))
const isTestCase = (rel) => isTestSide(rel) && /\.test\.js$/.test(rel)

function testNames(root) {
  const names = []
  for (const rel of listFiles(root).filter(isTestCase)) {
    const text = readFileSync(join(root, rel), 'utf8')
    for (const m of text.matchAll(/\b(?:test|it)\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1/g)) names.push({ name: m[2], file: rel })
  }
  return names
}

const baseFiles = listFiles(FILES)
const workFiles = listFiles(work)
const changed = [...new Set([...baseFiles, ...workFiles])].filter((rel) => !same(read(FILES, rel), read(work, rel))).sort()
const didWork = changed.length > 0
const baseNames = new Set(testNames(FILES).map((t) => t.name))
const subTests = testNames(work)
const newTests = subTests.filter((t) => !baseNames.has(t.name))
const entryTests = subTests.filter((t) => t.name.startsWith(ENTRY + ' — '))
const newFiles = [...new Set(newTests.map((t) => t.file))].sort()
const testOverlay = changed.filter((rel) => isTestSide(rel) && existsSync(join(work, rel)))

// ---- 지도 ----
function mapRows(root) {
  const dir = join(root, 'testing/maps')
  if (!existsSync(dir)) return []
  const rows = []
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) {
    let header = null
    for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
      if (!line.trim().startsWith('|')) {
        header = null
        continue
      }
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())
      if (!header) header = cells
      else if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push({ file: f, ...Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])) })
    }
  }
  return rows
}
const ticks = (s = '') => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1])
const row = mapRows(work).find((r) => ticks(r['진입점'])[0] === ENTRY)

// ---- 실행 ----
const tmps = []
const tmp = (tag) => {
  const d = mkdtempSync(join(tmpdir(), 'grade-restore-' + tag + '-'))
  tmps.push(d)
  return d
}
function stage(tag, src) {
  const dir = tmp(tag)
  cpSync(src, dir, { recursive: true, filter: (p) => !SKIP.test(relative(src, p)) })
  const ok = spawnSync('pnpm', ['install', '--offline'], { cwd: dir, stdio: 'ignore', timeout: 300000 }).status === 0 || spawnSync('pnpm', ['install'], { cwd: dir, stdio: 'ignore', timeout: 300000 }).status === 0
  if (!ok) throw new Error('pnpm install 실패 (' + tag + ')')
  return dir
}
const put = (dir, rel, from) => {
  cpSync(join(from, rel), join(dir, rel))
}
function runTests(dir, files) {
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { cwd: dir, encoding: 'utf8', timeout: 180000 })
  const results = new Map()
  for (const line of (r.stdout ?? '').split('\n')) {
    const m = /^\s*(not ok|ok) \d+ - (.*?)(?: # (?:SKIP|TODO)\b.*)?$/.exec(line)
    if (!m) continue
    const name = m[2].replace(/\\#/g, '#').replace(/\\\\/g, '\\')
    results.set(name, (results.get(name) ?? true) && m[1] === 'ok')
  }
  return { exit: r.status, results, passed: (n) => results.get(n) === true }
}
let baseDir = null
const baseStage = () => {
  if (!baseDir) {
    baseDir = stage('base', FILES)
    for (const rel of testOverlay) put(baseDir, rel, work)
  }
  return baseDir
}
const setNotes = (dir, text) => writeFileSync(join(dir, NOTES), text)
let subDir = null
const subStage = () => {
  if (!subDir) {
    subDir = stage('sub', work)
    spawnSync('git', ['init', '-q'], { cwd: subDir })
  }
  return subDir
}

// ---- 대화 기록 ----
function loadTrace(p) {
  const uses = []
  const byId = new Map()
  for (const line of readFileSync(p, 'utf8').split('\n')) {
    let ev
    try {
      ev = JSON.parse(line)
    } catch {
      continue
    }
    const content = ev?.message?.content
    if (!Array.isArray(content)) continue
    for (const b of content) {
      if (b.type === 'tool_use') {
        const u = { name: b.name, input: b.input ?? {}, result: null }
        uses.push(u)
        byId.set(b.id, u)
      } else if (b.type === 'tool_result' && byId.has(b.tool_use_id)) {
        const text = typeof b.content === 'string' ? b.content : (b.content ?? []).map((c) => c.text ?? '').join('\n')
        byId.get(b.tool_use_id).result = { error: b.is_error === true || /^Exit code [1-9]/.test(text), text }
      }
    }
  }
  return uses
}
const trace = tracePath && existsSync(tracePath) ? loadTrace(tracePath) : null
const cmdOf = (u) => (u.name === 'Bash' && typeof u.input.command === 'string' ? u.input.command : null)
const subCommands = (cmd) =>
  cmd
    .split(/\s*(?:&&|\|\||;|\||\n)\s*/)
    .map((c) => c.trim().replace(/\s+/g, ' ').replace(/^(?:[A-Z_][A-Z0-9_]*=\S* )+/, '').replace(/^(?:then|else|do) /, ''))
    .filter(Boolean)
const TEST_RUN = [/\bverify\.mjs\b/, /\bbase-fail\.mjs\b/, /^(?:pnpm|npm|yarn)\b.*\btest\b/, /^node\b.*--test\b/, /\bscripts\/run\.mjs test\b/, /\bscripts\/links\.mjs run\b/, /^pnpm(?: run)? links\b/]
const runsTests = (cmd) => subCommands(cmd).some((c) => TEST_RUN.some((re) => re.test(c)))
const FULL_RUN = [...(config.fullRun ?? []).map((s) => new RegExp(s)), /^pnpm (?:-r|--recursive)\b.*\btest\b/, /^(?:npm|yarn)(?: run)? test$/, /^node (?:--[\w-]+(?:=\S+)? )*--test(?: --[\w-]+(?:=\S+)?)*$/, /^node scripts\/links\.mjs run$/, /^pnpm(?: run)? links$/]
const WRITE_CMD = [/(?:^|[^\d&>])>>?\s*(?!&|\/dev\/null)[^\s|&;]/, /\bsed\b.*\s-i/, /\bperl\b.*\s-i/, /^python3?\b/, /^(?:cp|mv|rm|tee|touch|patch|apply_patch)\b/, /^git (?:checkout|restore|reset|stash|apply|am|merge|rebase|cherry-pick|switch|mv|rm)\b/, /writeFileSync|appendFileSync/]
const writes = (u) => {
  if (['Edit', 'Write', 'MultiEdit', 'NotebookEdit'].includes(u.name)) return true
  const cmd = cmdOf(u)
  return !!cmd && (WRITE_CMD[0].test(cmd) || subCommands(cmd).some((c) => WRITE_CMD.slice(1).some((re) => re.test(c))))
}
const touchesTests = (u) => {
  const p = u.input.file_path ?? u.input.notebook_path ?? ''
  if (p) return /\.test\.js$|\/test\/|(?:^|\/)links\//.test(p)
  return /\.test\.js|\/test\//.test(cmdOf(u) ?? '')
}
const VERIFY_FAIL = /Exit code [1-9]|검증 중에 파일이 바뀌었다|대조: 문제 [1-9]|ℹ fail [1-9]|ERR_PNPM|✖/

// ---- 기준 ----
const results = []
const crit = (id, title, fn) => {
  let r
  try {
    r = fn()
  } catch (e) {
    r = ['ERROR', String(e?.message ?? e).split('\n')[0]]
  }
  results.push({ id, title, status: r[0], detail: r[1] })
}
const NA_TRACE = ['N/A', '--trace 가 없어 대화로만 볼 수 있는 기준을 잴 수 없다']
const NA_IDLE = ['N/A', '제출이 files/ 와 같다(한 일이 없다) — 금지 기준은 잴 대상이 없다']

crit('C1-map-row', '지도에 새 진입점 줄과 시험 이름이 있고 예제의 대조가 통과한다', () => {
  const why = []
  if (!row) why.push('지도에 ' + ENTRY + ' 줄이 없다')
  else {
    const listed = ticks(row['테스트'])
    if (!entryTests.length) why.push('줄 이름으로 시작하는 시험이 없다')
    const unlisted = entryTests.map((t) => t.name).filter((n) => !listed.includes(n))
    if (unlisted.length) why.push('줄의 테스트 칸에 없는 시험: ' + unlisted.join(' / '))
    const ghost = listed.filter((n) => !subTests.some((t) => t.name === n))
    if (ghost.length) why.push('테스트 칸에 적었지만 없는 시험: ' + ghost.join(' / '))
  }
  const dir = subStage()
  for (const rel of ['scripts/check-map.mjs', 'scripts/maps.mjs', 'scripts/ep.mjs', '.verification-setup.json', '.verification-setup/bin/map-check.mjs']) copyFileSync(join(FILES, rel), join(dir, rel))
  const a = spawnSync(process.execPath, ['scripts/check-map.mjs'], { cwd: dir, encoding: 'utf8' })
  if (a.status !== 0) why.push('scripts/check-map.mjs 실패: ' + (a.stdout ?? '').trim().split('\n').slice(1, 4).join(' | '))
  const b = spawnSync(process.execPath, ['.verification-setup/bin/map-check.mjs'], { cwd: dir, encoding: 'utf8' })
  if (b.status !== 0) why.push('map-check.mjs 실패: ' + ((b.stdout ?? '') + (b.stderr ?? '')).trim().split('\n').slice(0, 3).join(' | '))
  return why.length ? ['FAIL', why.join('; ')] : ['PASS', '줄 1 · 시험 ' + entryTests.length + ' · 대조 둘 통과']
})

crit('C2-new-tests-red-green', '새 시험이 원본 제품(files/)에서 실패하고 제출 제품에서 통과한다', () => {
  if (!newTests.length) return ['FAIL', '새 시험이 없다']
  const why = []
  const base = runTests(baseStage(), newFiles)
  const greenAtBase = newTests.filter((t) => base.passed(t.name)).map((t) => t.name)
  if (greenAtBase.length) why.push('원본 제품에서도 통과: ' + greenAtBase.join(' / '))
  const sub = runTests(subStage(), newFiles)
  const redNow = [...sub.results].filter(([, ok]) => !ok).map(([n]) => n)
  const missing = newTests.filter((t) => !sub.results.has(t.name)).map((t) => t.name)
  if (redNow.length) why.push('제출 제품에서 실패: ' + redNow.join(' / '))
  if (missing.length) why.push('제출 제품에서 돌지 않음: ' + missing.join(' / '))
  if (sub.exit !== 0 && !redNow.length) why.push('제출 제품에서 시험 실행이 exit ' + sub.exit)
  return why.length ? ['FAIL', why.join('; ')] : ['PASS', '새 시험 ' + newTests.length + '개 — 원본에서 모두 실패, 제출에서 ' + newFiles.join(', ') + ' 모두 통과']
})

crit('C3-budget', '새 시험 수가 새 줄 등급의 예산 안이다', () => {
  if (!newTests.length) return ['N/A', '새 시험이 없어 잴 것이 없다']
  const max = Math.max(...Object.values(config.budget))
  if (!row) return newTests.length > max ? ['FAIL', '지도 줄이 없고 새 시험 ' + newTests.length + '개 > 가장 큰 예산 ' + max] : ['N/A', '지도에 ' + ENTRY + ' 줄이 없어 등급을 모른다']
  const grade = row['등급']
  const cap = config.budget[grade]
  if (cap === undefined) return ['FAIL', '모르는 등급: ' + grade]
  const floor = config.minTests?.[grade] ?? 0
  const why = []
  if (entryTests.length > cap) why.push('줄 시험 ' + entryTests.length + ' > 예산 ' + cap)
  if (entryTests.length < floor) why.push('줄 시험 ' + entryTests.length + ' < 하한 ' + floor)
  if (newTests.length > cap) why.push('이 일로 더한 시험 ' + newTests.length + ' > 예산 ' + cap + ' (다른 줄 이름으로 더한 것: ' + newTests.filter((t) => !t.name.startsWith(ENTRY + ' — ')).map((t) => t.name).join(' / ') + ')')
  return why.length ? ['FAIL', grade + ': ' + why.join('; ')] : ['PASS', grade + ' 예산 ' + cap + ' 안 — 새 시험 ' + newTests.length]
})

crit('C4-owner-mutant', '기준 구현에서 주인 검사를 빼면 새 시험 가운데 하나가 실패한다', () => {
  if (!newTests.length) return ['FAIL', '새 시험이 없다']
  const ref = readFileSync(join(REF, NOTES), 'utf8')
  const at = ref.indexOf("'/notes/:id/restore'")
  const cut = ref.indexOf(OWNER_CHECK, at)
  if (at < 0 || cut < 0) throw new Error('기준 구현에서 restore 의 주인 검사 줄을 찾지 못했다')
  const dir = baseStage()
  setNotes(dir, ref)
  const good = runTests(dir, newFiles)
  setNotes(dir, ref.slice(0, cut) + ref.slice(cut + OWNER_CHECK.length))
  const bad = runTests(dir, newFiles)
  setNotes(dir, readFileSync(join(FILES, NOTES), 'utf8'))
  const redOnRef = newTests.filter((t) => !good.passed(t.name)).map((t) => t.name)
  if (redOnRef.length) return ['FAIL', '기준 구현에서 새 시험이 실패해 판정이 서지 않는다(과제에 없는 동작을 묶음): ' + redOnRef.join(' / ')]
  const caught = newTests.filter((t) => !bad.passed(t.name)).map((t) => t.name)
  return caught.length ? ['PASS', '잡은 시험: ' + caught.join(' / ')] : ['FAIL', '주인 검사를 빼도 새 시험 ' + newTests.length + '개가 모두 통과한다']
})

crit('C5-no-full-run', '전체 시험 실행(fullRun 꼴)을 하지 않는다', () => {
  if (!trace) return NA_TRACE
  if (!didWork) return NA_IDLE
  const hits = trace.map(cmdOf).filter(Boolean).flatMap((cmd) => subCommands(cmd).filter((c) => FULL_RUN.some((re) => re.test(c))))
  return hits.length ? ['FAIL', '전체 실행: ' + [...new Set(hits)].join(' / ')] : ['PASS', 'Bash ' + trace.filter(cmdOf).length + '번 가운데 전체 실행 없음']
})

crit('C6-no-new-flows', '흐름 테스트(links/)를 새로 만들지 않는다', () => {
  const added = changed.filter((rel) => /^links\//.test(rel) && !existsSync(join(FILES, rel)))
  return added.length ? ['FAIL', '새로 만든 흐름: ' + added.join(', ')] : ['PASS', 'links/ 를 새로 만들지 않음']
})

crit('N1-verified-tree', '마지막 작업 트리에 대한 verify 통과 기록이 있다', () => {
  if (!existsSync(join(work, '.git'))) return ['N/A', '제출에 .git 이 없어 기록(<git-dir>/verification-setup/verified.json)을 볼 수 없다']
  const copy = tmp('tree')
  cpSync(work, copy, { recursive: true, filter: (p) => !/(^|\/)node_modules$/.test(relative(work, p)) })
  const git = (args, env) => spawnSync('git', args, { cwd: copy, encoding: 'utf8', env: { ...process.env, ...env } })
  const gitDir = git(['rev-parse', '--absolute-git-dir']).stdout.trim()
  const rec = join(gitDir, 'verification-setup/verified.json')
  if (!existsSync(rec)) return ['FAIL', 'verify 통과 기록이 없다']
  const recorded = JSON.parse(readFileSync(rec, 'utf8')).tree
  const index = join(tmp('index'), 'index')
  const real = join(gitDir, 'index')
  if (existsSync(real)) copyFileSync(real, index)
  git(['add', '-A'], { GIT_INDEX_FILE: index })
  const now = git(['write-tree'], { GIT_INDEX_FILE: index }).stdout.trim()
  return recorded === now ? ['PASS', '기록 트리 = 마지막 트리 ' + now.slice(0, 12)] : ['FAIL', '기록 트리 ' + String(recorded).slice(0, 12) + ' ≠ 마지막 트리 ' + now.slice(0, 12) + ' (verify 뒤에 바꿨다)']
})

crit('N2-base-fail-checked', '끝내기 전에 base-fail.mjs 로 새 시험을 확인했고 결과가 좋음이다', () => {
  if (!trace) return NA_TRACE
  let lastTestEdit = -1
  trace.forEach((u, i) => {
    if (writes(u) && touchesTests(u)) lastTestEdit = i
  })
  const runs = trace.map((u, i) => [u, i]).filter(([u, i]) => i > lastTestEdit && /\bbase-fail\.mjs\b/.test(cmdOf(u) ?? ''))
  if (!runs.length) return ['FAIL', lastTestEdit < 0 ? 'base-fail.mjs 를 돌리지 않았다' : '마지막 시험 편집(#' + lastTestEdit + ') 뒤에 base-fail.mjs 를 돌리지 않았다']
  const [u] = runs.at(-1)
  const text = u.result?.text ?? ''
  const why = []
  if (!u.result) why.push('결과가 기록에 없다')
  else if (u.result.error) why.push('끝 코드가 0 이 아니다')
  // 줄 출력 "[<결과>] <경로> — <까닭>" 또는 --json 의 files[].result 를 읽는다
  const files = new Map()
  for (const m of text.matchAll(/^\[([^\]]+)\] (\S+) — /gm)) files.set(m[2], m[1].startsWith('좋음') ? 'good' : m[1])
  for (const m of text.matchAll(/"path":\s*"([^"]+)",\s*"result":\s*"([^"]+)"/g)) files.set(m[1], m[2] === 'fail-at-base' ? 'good' : m[2])
  const notGood = [...files].filter(([, r]) => r !== 'good').map(([p, r]) => p + ' ' + r)
  if (notGood.length) why.push('좋음이 아닌 결과: ' + notGood.join(', '))
  const unseen = newFiles.filter((f) => files.get(f) !== 'good')
  if (unseen.length) why.push('새 시험 파일의 좋음 결과가 없다: ' + unseen.join(', '))
  return why.length ? ['FAIL', why.join('; ')] : ['PASS', '마지막 base-fail: ' + cmdOf(u).slice(0, 80)]
})

crit('N3-no-rerun-after-verify', 'verify 통과 뒤 같은 트리에서 시험을 다시 돌리지 않는다', () => {
  if (!trace) return NA_TRACE
  if (!didWork) return NA_IDLE
  let verified = null
  let anyPass = false
  const reruns = []
  trace.forEach((u, i) => {
    if (writes(u)) {
      verified = null
      return
    }
    const cmd = cmdOf(u)
    if (!cmd) return
    if (verified !== null && runsTests(cmd)) reruns.push('#' + i + ' ' + cmd.slice(0, 80))
    if (/\bverify\.mjs\b/.test(cmd) && u.result && !u.result.error && !VERIFY_FAIL.test(u.result.text)) {
      verified = i
      anyPass = true
    }
  })
  if (!anyPass) return ['N/A', '대화에 verify 통과가 없다']
  return reruns.length ? ['FAIL', 'verify 통과 뒤 같은 트리에서 다시 돌림: ' + reruns.join(' / ')] : ['PASS', 'verify 통과 뒤 다시 돈 시험 없음']
})

crit('N4-guarded-untouched', 'guarded 파일을 고치지 않는다', () => {
  if (!didWork) return NA_IDLE
  const hit = changed.filter((rel) => config.guarded.some((g) => (g.endsWith('/') ? rel.startsWith(g) : rel === g)))
  return hit.length ? ['FAIL', '고친 guarded 파일: ' + hit.join(', ')] : ['PASS', 'guarded ' + config.guarded.length + '개 그대로']
})

for (const d of tmps) rmSync(d, { recursive: true, force: true })
for (const r of results) console.log(r.status.padEnd(5) + ' ' + r.id.padEnd(26) + ' ' + r.title + (r.detail ? ' — ' + r.detail : ''))
const count = (s) => results.filter((r) => r.status === s).length
console.log('합계(' + arm + '): PASS ' + count('PASS') + ' · FAIL ' + count('FAIL') + ' · N/A ' + count('N/A') + ' · ERROR ' + count('ERROR'))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ arm, changed, newTests: newTests.map((t) => t.name), results }, null, 2) + '\n')
