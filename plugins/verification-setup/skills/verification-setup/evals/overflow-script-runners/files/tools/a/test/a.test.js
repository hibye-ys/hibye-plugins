import assert from 'node:assert/strict'
import test from 'node:test'
import { label } from '../src/index.js'

test('tools a — 라벨을 소문자로 다듬는다', () => {
  assert.equal(label('  Hello World '), 'hello-world')
})
