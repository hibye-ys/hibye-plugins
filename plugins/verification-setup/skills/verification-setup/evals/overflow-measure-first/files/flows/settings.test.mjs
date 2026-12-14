import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 settings — 고른 테마가 남는다', () => {
  const { screens, store } = boot()
  assert.deepEqual(screens['screen settings']({ theme: 'dark' }), { theme: 'dark' })
  assert.equal(store.users.update('mina', {}).theme, 'dark')
})
