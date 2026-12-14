import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

test('흐름 http/tags-list — 만든 노트의 태그가 태그 목록에 보인다', async (t) => {
  const { client, close } = await startApi(world('tags-list'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work'] })
  assert.deepEqual((await client.tags.list()).map((x) => x.name), ['work'])
})
