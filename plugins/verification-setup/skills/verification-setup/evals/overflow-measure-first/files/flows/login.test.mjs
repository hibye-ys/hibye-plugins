import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 login — 맞는 비밀번호로만 들어간다', () => {
  const { screens } = boot(null)
  assert.deepEqual(screens['screen login']({ name: 'mina', password: 'nope' }), { message: '이름이나 비밀번호가 틀렸다' })
  assert.deepEqual(screens['screen notes.list']().titles, [])
  assert.deepEqual(screens['screen login']({ name: 'mina', password: 'pw-mina' }), { message: 'mina 님 반갑다' })
})
