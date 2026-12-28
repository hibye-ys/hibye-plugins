import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listPage } from '../src/render/list.js'

test('목록 — 제목의 꺾쇠가 글자로 보인다', () => {
  assert.match(listPage([{ id: 1, title: '<b>공지</b>' }]), /&lt;b&gt;공지/)
})
