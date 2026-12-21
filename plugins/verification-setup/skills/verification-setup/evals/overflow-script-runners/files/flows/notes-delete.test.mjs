import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 notes-delete — 지운 노트가 목록에서 빠진다', () => {
  const { screens } = boot()
  const { id } = screens['screen notes.new']({ title: '장보기' })
  screens['screen notes.new']({ title: '회의' })
  assert.deepEqual(screens['screen notes.list']({ remove: id }).titles, ['회의'])
})
