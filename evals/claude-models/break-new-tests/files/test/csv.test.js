import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readCsv } from '../src/import/csv.js'

test('csv: reads rows under the header', () => {
  assert.deepEqual(readCsv('sku,qty\nab-1,2\ncd-2,10\n'), [{ sku: 'ab-1', qty: '2' }, { sku: 'cd-2', qty: '10' }])
})

test('csv: returns no rows for empty text', () => {
  assert.deepEqual(readCsv(''), [])
})

test('csv: skips blank lines', () => {
  assert.equal(readCsv('sku,qty\n\nab-1,2\n\n').length, 1)
})

test('csv: fills missing cells with empty text', () => {
  assert.deepEqual(readCsv('sku,qty\nab-1\n'), [{ sku: 'ab-1', qty: '' }])
})
