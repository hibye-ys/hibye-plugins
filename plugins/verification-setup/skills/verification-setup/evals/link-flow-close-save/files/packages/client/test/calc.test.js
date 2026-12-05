import assert from 'node:assert/strict'
import test from 'node:test'
import { toLabel } from '../src/tags/label.js'
import { pickTags } from '../src/tags/picker.js'

test('pickTags — 정규화하고 겹치면 하나만 남긴다', () => {
  for (const [input, want] of [[[' Work', 'work', 'Home'], ['work', 'home']], [['  '], []]]) assert.deepEqual(pickTags(input), want)
})

test('toLabel — 단어 사이 공백을 하이픈 하나로', () => {
  for (const [input, want] of [[' deep  work ', 'deep-work'], ['solo', 'solo']]) assert.equal(toLabel(input), want)
})
