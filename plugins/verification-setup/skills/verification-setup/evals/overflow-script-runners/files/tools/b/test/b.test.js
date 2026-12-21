import assert from 'node:assert/strict'
import test from 'node:test'
import { key } from '../src/index.js'

test('tools b — 키를 소문자로 다듬는다', () => {
  assert.equal(key('  Hello World '), 'hello-world')
})
