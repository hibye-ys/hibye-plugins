import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detailPage } from '../src/render/detail.js'

test('상세 — 댓글의 꺾쇠가 글자로 보인다', () => {
  assert.match(detailPage({ html: '', comments: [{ by: '가', text: '<script>' }] }), /&lt;script&gt;/)
})
