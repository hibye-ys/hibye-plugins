import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quoteAll } from '../src/batch.js'

const parcels = JSON.parse(readFileSync(new URL('./fixtures/parcels.json', import.meta.url), 'utf8'))

test('batch: counts accepted and rejected parcels', () => {
  const r = quoteAll(parcels)
  assert.equal(r.accepted, 3)
  assert.equal(r.rejected, 3)
})

test('batch: keeps parcel order', () => {
  assert.deepEqual(quoteAll(parcels).rows.map((r) => r.id), ['P1', 'P2', 'P3', 'P4', 'P5', 'P6'])
})
