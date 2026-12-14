import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toMarkdown } from '../src/export.js'

test('toMarkdown — 제목 순으로 마크다운을 만든다', () => {
  const md = toMarkdown([
    { title: '장보기', body: '우유' },
    { title: '가계부', body: '3월' },
  ])
  assert.equal(md, '## 가계부\n\n3월\n\n## 장보기\n\n우유\n')
})
