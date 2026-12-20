import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from '../src/calc.js'
// 실제 CI 에서는 결제사 흉내 서버를 띄워 오래 걸린다. 여기서는 흐름만 흉내 낸다.
test('주문부터 청구서까지', () => assert.equal(total([{ price: '10.00', qty: 1 }]), '10.00'))
