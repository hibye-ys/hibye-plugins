import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import test from 'node:test'
import { fill, loadPrompt } from '../src/index.js'

const tasks = readdirSync(new URL('../../../prompts/', import.meta.url)).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3))

test('fill — 모든 프롬프트는 채울 수 있는 칸만 쓰고, 칸은 값으로 바뀐다', () => {
  assert.ok(tasks.includes('summarize'))
  for (const task of tasks) {
    const out = fill(loadPrompt(task), { title: 'Plan', tags: 'work' })
    assert.doesNotMatch(out, /\{\{/, task)
  }
  assert.equal(fill('제목 {{title}} · 태그 {{tags}}', { title: 'Plan', tags: 'work' }), '제목 Plan · 태그 work')
})
