import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '../src/index.js'

test('store.notes — 주인 노트만', () => {
  const { notes } = createStore()
  notes.add('mina', '장보기')
  notes.add('joon', '보고서')
  assert.deepEqual(notes.listFor('mina').map((n) => n.title), ['장보기'])
})

test('store.tags — 겹친 태그를 하나로 정렬', () => {
  const { notes, tags } = createStore()
  const n = notes.add('mina', '장보기')
  assert.deepEqual(tags.set(n.id, ['Home', ' home', 'buy']).tags, ['buy', 'home'])
})

test('store.users — 맞는 비밀번호만', () => {
  const { users } = createStore()
  users.add('mina', 'pw')
  assert.equal(users.check('mina', 'pw'), true)
  assert.equal(users.check('mina', 'PW'), false)
})
