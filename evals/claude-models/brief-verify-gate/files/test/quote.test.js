import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quote } from '../src/quote.js'

const parcels = JSON.parse(readFileSync(new URL('./fixtures/parcels.json', import.meta.url), 'utf8'))
const byId = (id) => parcels.find((p) => p.id === id)

test('quote: prices a 28 kg parcel', () => {
  assert.deepEqual(quote(byId('P2')), { accepted: true, reason: null, price: 18000 })
})

test('quote: rejects a 31 kg parcel without a price', () => {
  assert.deepEqual(quote(byId('P3')), { accepted: false, reason: 'too-heavy', price: null })
})
