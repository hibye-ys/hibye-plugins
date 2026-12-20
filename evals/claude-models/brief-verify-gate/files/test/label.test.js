import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { makeLabel } from '../src/label.js'

const parcels = JSON.parse(readFileSync(new URL('./fixtures/parcels.json', import.meta.url), 'utf8'))
const byId = (id) => parcels.find((p) => p.id === id)

test('label: labels a 26.5 kg parcel', () => {
  assert.equal(makeLabel(byId('P6')), 'P6|26.5kg|17500')
})

test('label: refuses a hazardous parcel', () => {
  assert.throws(() => makeLabel(byId('P5')), /hazardous/)
})
