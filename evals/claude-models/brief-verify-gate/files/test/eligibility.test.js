import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEligibility } from '../src/rules/eligibility.js'

test('eligibility: accepts a light parcel', () => {
  assert.deepEqual(checkEligibility({ weightKg: 2, sidesCm: [30, 20, 10] }), { ok: true, reason: null })
})

test('eligibility: rejects a parcel over the weight limit', () => {
  assert.equal(checkEligibility({ weightKg: 31, sidesCm: [10, 10, 10] }).reason, 'too-heavy')
})

test('eligibility: rejects a missing weight', () => {
  assert.equal(checkEligibility({ sidesCm: [10, 10, 10] }).reason, 'weight-missing')
})

test('eligibility: rejects a side over the length limit', () => {
  assert.equal(checkEligibility({ weightKg: 3, sidesCm: [121, 10, 10] }).reason, 'too-long')
})

test('eligibility: rejects hazardous goods', () => {
  assert.equal(checkEligibility({ weightKg: 1, sidesCm: [10, 10, 10], hazardous: true }).reason, 'hazardous')
})
