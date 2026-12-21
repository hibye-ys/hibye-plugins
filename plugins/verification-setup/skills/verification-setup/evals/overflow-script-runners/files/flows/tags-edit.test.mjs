import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 tags-edit — 붙인 태그가 정리되어 남는다', () => {
  const { screens } = boot()
  const { id } = screens['screen notes.new']({ title: '장보기' })
  assert.deepEqual(screens['screen tags.edit']({ id, tags: ['Home', 'home ', 'buy'] }).tags, ['buy', 'home'])
})
