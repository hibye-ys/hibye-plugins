import assert from 'node:assert/strict'
import test from 'node:test'
import { readPersona, validatePersona } from '../src/index.js'

test('agent persona — 페르소나 형식을 지킨다', () => {
  assert.equal(validatePersona(readPersona()), true)
})
