import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dailyReport } from '../src/report.js'

const parcels = JSON.parse(readFileSync(new URL('./fixtures/parcels.json', import.meta.url), 'utf8'))

test('report: sums revenue of accepted parcels', () => {
  assert.equal(dailyReport(parcels).revenue, 40500)
})

test('report: counts rejection reasons', () => {
  assert.deepEqual(dailyReport(parcels).reasons, { 'too-heavy': 1, 'too-long': 1, hazardous: 1 })
})
