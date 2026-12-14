import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '@memo/store'
import { buildMessages, messagesFor } from '../src/index.js'

test('buildMessages — 페르소나를 system 으로, 노트를 user 로 싣는다', () => {
  const [system, user] = buildMessages({ title: '회의', body: '내일 10시' })
  assert.equal(system.role, 'system')
  assert.match(system.content, /^# \S.*\n\n\S/)
  assert.deepEqual(user, { role: 'user', content: '제목: 회의\n\n내일 10시' })
})

test('messagesFor — 없는 노트는 null', () => {
  const store = createStore()
  assert.equal(messagesFor(store, '1'), null)
  store.add({ title: '장보기', body: '우유' })
  assert.equal(messagesFor(store, '1')[1].content, '제목: 장보기\n\n우유')
})
