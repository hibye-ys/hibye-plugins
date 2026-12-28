import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageCount } from '../src/paging.js'

test('쪽 수 — 나누어떨어지면 빈 쪽을 더하지 않는다', () => {
  assert.deepEqual([0, 9, 10, 11].map((n) => pageCount(n, 10)), [1, 1, 1, 2])
})
