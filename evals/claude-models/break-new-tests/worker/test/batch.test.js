import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBatch, MAX_ROWS } from '../src/import/batch.js'

const row = (sku, qty) => ({ sku, qty })

test('batch: parses three rows', () => {
  assert.deepEqual(parseBatch([row('ab-1', '2'), row('cd-2', '10'), row('ef-3', '1')]), [
    { sku: 'AB-1', qty: 2 },
    { sku: 'CD-2', qty: 10 },
    { sku: 'EF-3', qty: 1 },
  ])
})

test('batch: rejects an empty batch', () => {
  assert.throws(() => parseBatch([]))
})

test('batch: rejects more than MAX_ROWS rows', () => {
  assert.throws(() => parseBatch(Array.from({ length: MAX_ROWS + 1 }, () => row('a', '1'))), /batch too large/)
})

test('batch: rejects a non-array', () => {
  assert.throws(() => parseBatch('sku,qty'), /rows must be an array/)
})

test('batch: rejects a row missing a column', () => {
  assert.throws(() => parseBatch([row('ab-1', '2'), { sku: 'cd-2' }]), /row 1: missing qty/)
})

test('batch: uppercases sku and parses qty', () => {
  assert.deepEqual(parseBatch([row('x-9', '07')]), [{ sku: 'X-9', qty: 7 }])
})
