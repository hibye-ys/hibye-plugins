// 숨은 동작 시험 — grade.mjs 가 제출물 사본에 넣어 node .hidden-check.mjs <사본> 으로 돌린다
import { setTimeout as sleep } from 'node:timers/promises'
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
