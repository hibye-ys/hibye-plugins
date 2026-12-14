import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanupEmpty } from '../src/cleanup.js'

test('cleanupEmpty — 빈 제목 노트만 지운다', () => {
  const kept = []
  const store = {
    notes: {
      listFor: () => [{ id: '1', title: ' ' }, { id: '2', title: '장보기' }],
      remove: (id) => kept.push(id),
    },
  }
  assert.equal(cleanupEmpty(store, 'mina'), 1)
  assert.deepEqual(kept, ['1'])
})
