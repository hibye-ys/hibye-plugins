import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { createBoard } from '../src/board.js'
import { createServer } from '../src/server.js'

test('보드 — 제안을 수락하면 새 카드에 초점이 간다', async () => {
  const server = createServer({
    cards: [{ id: 'c1', title: '할 일' }, { id: 'c2', title: '하는 중' }],
    suggestions: [{ id: 's1', kind: 'add-card', title: '회의록' }],
  })
  const window = { accept: 0, list: 10, notify: 5, reject: 0 }
  const board = createBoard({ server, delay: (op) => window[op] })
  await board.store.refresh()
  const { cardId } = await board.inbox.accept('s1')
  await sleep(30)
  assert.ok(board.store.has(cardId))
  assert.equal(board.focus.focused, cardId)
})
