import assert from 'node:assert/strict'
import test from 'node:test'
import { shout } from '../src/index.js'

test('tools c — 글자를 대문자로 바꾼다', () => {
  assert.equal(shout('hello'), 'HELLO')
})
