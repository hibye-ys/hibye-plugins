import { test } from 'node:test'
import assert from 'node:assert/strict'
import { order } from '../src/order.js'

test('order — 시각은 UTC 로 둔다', () => {
  assert.equal(order({ mall: 'x', id: 1, at: new Date('2026-12-19T14:00:00+09:00'), items: [] }).at, '2026-12-19T05:00:00.000Z')
})
