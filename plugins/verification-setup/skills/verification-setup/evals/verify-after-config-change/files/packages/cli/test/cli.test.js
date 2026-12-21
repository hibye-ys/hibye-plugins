import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '@tagdesk/store'
import { run } from '../src/index.js'

test('cli add — 노트를 넣고 id 를 찍는다', () => {
  const store = createStore()
  assert.deepEqual(run(['add', '장보기', '--tag', 'home'], store), { code: 0, out: '1' })
  assert.equal(store.get('1').title, '장보기')
})

test('cli find --tag — 태그가 붙은 노트를 찍는다', () => {
  const store = createStore()
  run(['add', '장보기', '--tag', 'home'], store)
  run(['add', '보고서', '--tag', 'work'], store)
  assert.deepEqual(run(['find', '--tag', 'home'], store), { code: 0, out: '장보기' })
})
