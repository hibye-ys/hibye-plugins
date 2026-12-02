import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

test('흐름 http/tags-list — 만든 태그가 목록에 보인다', async (t) => {
  const { client, close } = await startApi(world('tags-list'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work'] })
  assert.deepEqual(await client.tags.list(), [{ id: 2, name: 'work' }])
})

test('흐름 http/tags-list — 태그가 없으면 빈 목록', async (t) => {
  const { client, close } = await startApi(world('tags-list-empty'))
  t.after(close)
  assert.deepEqual(await client.tags.list(), [])
})
