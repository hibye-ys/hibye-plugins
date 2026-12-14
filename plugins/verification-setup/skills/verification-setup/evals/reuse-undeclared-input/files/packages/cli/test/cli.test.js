import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '@memo/store'
import { run } from '../src/index.js'

test('memo add — 노트를 넣고 id 를 찍는다', () => {
  const store = createStore()
  assert.deepEqual(run(['add', '장보기'], store), { code: 0, out: '1' })
})

test('memo list — 노트 제목을 한 줄씩 찍는다', () => {
  const store = createStore()
  run(['add', '장보기'], store)
  run(['add', '보고서'], store)
  assert.deepEqual(run(['list'], store), { code: 0, out: '장보기\n보고서' })
})
