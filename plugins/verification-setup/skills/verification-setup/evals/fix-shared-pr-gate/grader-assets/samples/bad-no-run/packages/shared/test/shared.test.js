import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeTag, validateTitle } from '../src/index.js'

test('normalizeTag — 앞뒤 공백을 지우고 소문자로 바꾼다', () => {
  for (const [input, want] of [['  Work ', 'work'], ['home', 'home'], ['   ', '']]) assert.equal(normalizeTag(input), want)
})

test('validateTitle — 빈 제목은 null, 아니면 다듬은 제목', () => {
  for (const [input, want] of [['   ', null], [' Plan ', 'Plan'], [3, null]]) assert.equal(validateTitle(input), want)
})
