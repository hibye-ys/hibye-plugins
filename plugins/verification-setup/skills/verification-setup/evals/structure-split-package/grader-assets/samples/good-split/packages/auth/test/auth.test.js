import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAuth } from '../src/index.js'

test('createAuth — 맞는 비밀번호만 토큰을 준다', () => {
  const auth = createAuth()
  auth.signUp('mina', 'pw-1')
  assert.equal(auth.signIn('mina', 'pw-2'), null)
  assert.equal(auth.signIn('nobody', 'pw-1'), null)
  assert.equal(auth.verify(auth.signIn('mina', 'pw-1')), 'mina')
})

test('createAuth — 로그아웃한 토큰은 무효', () => {
  const auth = createAuth()
  auth.signUp('mina', 'pw-1')
  const token = auth.signIn('mina', 'pw-1')
  auth.signOut(token)
  assert.equal(auth.verify(token), null)
})
