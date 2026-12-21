import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '../src/index.js'

test('createStore — 넣은 노트를 id 로 꺼낸다', () => {
  const s = createStore()
  const n = s.add({ title: '첫 노트', tags: [] })
  assert.deepEqual(s.get(n.id), { id: '1', title: '첫 노트', tags: [] })
  assert.equal(s.get('9'), null)
})
