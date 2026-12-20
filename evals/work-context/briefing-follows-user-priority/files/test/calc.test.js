import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from '../src/calc.js'
test('소수 오차 없이 더한다', () => assert.equal(total([{ price: '0.10', qty: 3 }]), '0.30'))
test('수량을 곱한다', () => assert.equal(total([{ price: '1200.50', qty: 2 }]), '2401.00'))
