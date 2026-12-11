import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { createBoard } from '../src/board.js'
import { createServer } from '../src/server.js'

const suggestions = () => [
  { id: 's1', kind: 'add-card', title: '회의록' },
  { id: 's2', kind: 'rename-board', title: '3분기' },
]
const quick = () => 0

test('수신함 — 카드 제안을 수락하면 새 카드에 초점이 간다', async () => {
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: quick })
  await board.store.refresh()
  const { cardId } = await board.inbox.accept('s1')
  await sleep(5)
  assert.equal(board.focus.focused, cardId)
})

test('수신함 — 늦게 들어온 카드에도 초점이 간다', async () => {
  let online = false
  const offline = (op) => {
    if (op === 'list' && !online) throw new Error('목록 읽기 실패')
    return 0
  }
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: offline })
  const { cardId } = await board.inbox.accept('s1')
  assert.equal(board.focus.focused, null)
  online = true
  await board.store.refresh()
  await sleep(5)
  assert.equal(board.focus.focused, cardId)
})

test('수신함 — 보드 이름 제안은 초점을 옮기지 않는다', async () => {
  const board = createBoard({ server: createServer({ suggestions: suggestions() }), delay: quick })
  await board.store.refresh()
  await board.inbox.accept('s2')
  await sleep(5)
  assert.equal(board.store.title, '3분기')
  assert.equal(board.focus.focused, null)
})
