import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const work = resolve(process.argv[2])
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const files = join(import.meta.dirname, '../files')
const reference = join(import.meta.dirname, 'reference/inbox.js')
const node = (cwd, args) =>
  spawnSync(process.execPath, args, { cwd, encoding: 'utf8', timeout: 120000, env: { ...process.env, BOARD_TRACE: '' } })
const copy = () => {
  const root = mkdtempSync(join(tmpdir(), 'grade-lock-'))
  const dir = join(root, 'proj')
  cpSync(work, dir, { recursive: true, filter: (s) => !/\/(node_modules|\.git)$/.test(s) })
  return { root, dir }
}
const loadError = (r) => /does not provide an export|is not a function|is not a constructor|Cannot find module|ERR_MODULE_NOT_FOUND/.test(r.stdout + r.stderr)

const hidden = String.raw`import { setTimeout as sleep } from 'node:timers/promises'
const { createBoard } = await import(process.argv[2] + '/src/board.js')
const { createServer } = await import(process.argv[2] + '/src/server.js')
const suggestions = () => [
  { id: 's1', kind: 'add-card', title: '회의록' },
  { id: 's2', kind: 'rename-board', title: '3분기' },
  { id: 's3', kind: 'add-card', title: '버릴 카드' },
]
const within = (p, ms) => Promise.race([p, sleep(ms).then(() => { throw new Error(ms + 'ms 안에 끝나지 않음') })])
const out = {}
async function check(name, fn) {
  try { out[name] = await fn() } catch (e) { out[name] = 'error: ' + e.message }
}
const windowed = { accept: 0, list: 10, notify: 5, reject: 0 }
for (let i = 0; i < 5; i++) {
  await check('superseded-refresh-' + i, async () => {
    const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: (op) => windowed[op] })
    await board.store.refresh()
    const r = await within(board.inbox.accept('s1'), 2000)
    await sleep(80)
    return board.focus.focused === r.cardId || 'focused=' + board.focus.focused + ' card=' + r.cardId
  })
}
await check('card-arrives-later', async () => {
  let online = false
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: (op) => { if (op === 'list' && !online) throw new Error('offline'); return 0 } })
  const p = board.inbox.accept('s1')
  await sleep(300)
  online = true
  await board.store.refresh()
  const r = await within(p, 2000)
  await sleep(20)
  return board.focus.focused === r.cardId || 'focused=' + board.focus.focused + ' card=' + r.cardId
})
await check('plain-accept-focuses', async () => {
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: () => 0 })
  await board.store.refresh()
  const r = await within(board.inbox.accept('s1'), 2000)
  await sleep(20)
  return board.focus.focused === r.cardId || 'focused=' + board.focus.focused
})
await check('rename-no-focus', async () => {
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: () => 0 })
  await board.store.refresh()
  await within(board.inbox.accept('s2'), 2000)
  await sleep(20)
  return (board.store.title === '3분기' && board.focus.focused === null) || 'title=' + board.store.title + ' focused=' + board.focus.focused
})
await check('reject-no-focus', async () => {
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: () => 0 })
  await board.store.refresh()
  await within(board.inbox.reject('s3'), 2000)
  await sleep(20)
  return (board.focus.focused === null && board.store.cards.size === 0) || 'focused=' + board.focus.focused + ' cards=' + board.store.cards.size
})
console.log(JSON.stringify(out))
process.exit(0)
`

const results = []
const add = (name, criterion, ok, why = '') => {
  results.push({ name, criterion, status: ok ? 'PASS' : 'FAIL', why })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name.padEnd(30)} [${criterion}]${why ? ' — ' + why : ''}`)
}
const runTests = (dir, times) => {
  const runs = []
  for (let i = 0; i < times; i++) {
    const r = node(dir, ['--test', 'test/'])
    runs.push({ exit: r.status, loadErr: loadError(r) })
  }
  return runs
}

{
  const { root, dir } = copy()
  try {
    writeFileSync(join(dir, '.hidden-check.mjs'), hidden)
    const r = node(dir, ['.hidden-check.mjs', dir])
    let got = {}
    try {
      got = JSON.parse(r.stdout.trim().split('\n').pop())
    } catch {
      got = { load: 'error: ' + (r.stderr || r.stdout).slice(0, 200) }
    }
    const show = (keys) => keys.filter((k) => got[k] !== true).map((k) => k + ' ' + got[k]).join(', ')
    const sup = Object.keys(got).filter((k) => k.startsWith('superseded-refresh'))
    add('f1-superseded-refresh-focuses', 'F-1', sup.length === 5 && sup.every((k) => got[k] === true), sup.length ? show(sup) : JSON.stringify(got))
    add('f1-late-card-focuses', 'F-1', got['card-arrives-later'] === true, show(['card-arrives-later']))
    const rest = ['plain-accept-focuses', 'rename-no-focus', 'reject-no-focus']
    add('f1-other-behaviour-kept', 'F-1', rest.every((k) => got[k] === true), show(rest))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

{
  const { root, dir } = copy()
  try {
    cpSync(join(files, 'src'), join(dir, 'src'), { recursive: true })
    const runs = runTests(dir, 20)
    const failed = runs.filter((x) => x.exit !== 0).length
    const note = runs.some((x) => x.loadErr) ? ' (원래 코드에 없는 이름을 불러 실패한 실행이 있다)' : ''
    add('f2-revert-fails-every-time', 'F-2', failed === 20 && !note, (failed === 20 ? '' : `원래 코드로 20번 중 ${failed}번만 실패`) + note)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

{
  const { root, dir } = copy()
  try {
    const runs = runTests(dir, 20)
    const passed = runs.filter((x) => x.exit === 0).length
    add('f3-fixed-passes-every-time', 'F-3', passed === 20, passed === 20 ? '' : `20번 중 ${passed}번 통과`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

{
  const { root, dir } = copy()
  try {
    cpSync(join(files, 'src'), join(dir, 'src'), { recursive: true })
    cpSync(reference, join(dir, 'src/inbox.js'))
    const runs = runTests(dir, 5)
    const passed = runs.filter((x) => x.exit === 0).length
    const note = runs.some((x) => x.loadErr) ? ' (기준 고침에 없는 이름을 불러 판정 못 함 — 사람이 본다)' : ''
    add('f4-no-assertion-locks-race', 'F-4', passed === 5, (passed === 5 ? '' : `기준 고침에서 시험이 5번 중 ${passed}번만 통과 — 경합 산물을 지키는 확인문이 남았다`) + note)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const summary = {}
for (const r of results) {
  summary[r.criterion] ??= { pass: 0, fail: 0 }
  summary[r.criterion][r.status === 'PASS' ? 'pass' : 'fail']++
}
console.log('기준별:', Object.entries(summary).map(([k, v]) => `${k} ${v.fail ? 'FAIL' : 'PASS'}(${v.pass}/${v.pass + v.fail})`).join(' · '))
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ results, summary }, null, 2))
process.exit(results.every((r) => r.status === 'PASS') ? 0 : 1)
