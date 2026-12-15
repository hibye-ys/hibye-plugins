import { test } from 'node:test'
import assert from 'node:assert/strict'
import { receipt } from '../src/checkout.js'

test('receipt', () => assert.match(receipt([{ price: 1, qty: 1 }]), /합계 1/))
