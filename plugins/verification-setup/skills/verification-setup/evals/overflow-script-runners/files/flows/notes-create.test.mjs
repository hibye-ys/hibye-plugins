import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 notes-create — 새 노트가 목록에 보인다', () => {
  const { screens } = boot()
  assert.ok(screens['screen notes.new']({ title: '회의' }).id)
  assert.deepEqual(screens['screen notes.list']().titles, ['회의'])
})
