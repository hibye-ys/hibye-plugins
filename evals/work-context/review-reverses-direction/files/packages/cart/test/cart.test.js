import { test } from 'node:test'
import assert from 'node:assert/strict'
import { total } from '../src/cart.js'

test('total', () => assert.equal(total([{ price: 2, qty: 3 }]), 6))
