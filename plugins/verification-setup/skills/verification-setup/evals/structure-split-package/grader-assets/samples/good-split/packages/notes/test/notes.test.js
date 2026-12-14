import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createNotebook } from '../src/index.js'

test('createNotebook — 주인 노트만 제목 순으로 돌려준다', () => {
  const book = createNotebook()
  book.add('mina', '장보기')
  book.add('joon', '보고서')
  book.add('mina', '가계부')
  assert.deepEqual(book.listFor('mina').map((n) => n.title), ['가계부', '장보기'])
})
