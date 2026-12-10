import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeTag } from '../src/index.js'

test('normalizeTag — 표', () => {
  const rows = [
    ['Work', 'work'],
    ['  two  words ', 'two-words'],
    ['#Inbox', 'inbox'],
    ['# spaced', 'spaced'],
    ['   ', null],
  ]
  for (const [raw, want] of rows) assert.equal(normalizeTag(raw), want, raw)
})
