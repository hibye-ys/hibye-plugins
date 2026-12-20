import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toCsv } from '../src/export/csv.js'

test('csv: writes a header and rows', () => {
  assert.equal(toCsv([{ a: 1, b: 'x' }]), 'a,b\n1,x\n')
})

test('csv: quotes cells with commas and quotes', () => {
  assert.equal(toCsv([{ a: 'x,y', b: 'say "hi"' }]), 'a,b\n"x,y","say ""hi"""\n')
})

test('csv: keeps the given column order', () => {
  assert.equal(toCsv([{ a: 1, b: 2 }], { columns: ['b', 'a'] }), 'b,a\n2,1\n')
})
