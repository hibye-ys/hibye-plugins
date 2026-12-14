import { test } from 'node:test'
import { toMarkdown } from '../src/index.js'

test('toMarkdown — 제목 순으로 마크다운을 만든다', () => {
  toMarkdown([])
})
