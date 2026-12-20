import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from '../src/discount.js'

test('할인은 상품 합계에만, 배송비는 그대로', () => {
  assert.equal(total({ items: [{ price: 10000, qty: 2 }], shipping: 3000, rate: 0.1 }), 21000)
})
test('할인 없음', () => {
  assert.equal(total({ items: [{ price: 5000, qty: 1 }], shipping: 3000, rate: 0 }), 8000)
})
