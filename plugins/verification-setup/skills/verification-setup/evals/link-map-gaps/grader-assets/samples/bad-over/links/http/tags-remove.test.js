import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

test('흐름 http/tags-remove — 태그를 지우면 노트 목록에서 그 태그가 빠진다', async (t) => {
  const { client, close } = await startApi(world('tags-remove'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work', 'home'] })
  const work = (await client.tags.list()).find((tag) => tag.name === 'work')
  await client.tags.remove(work.id)
  assert.deepEqual((await client.notes.list()).map((n) => n.tags), [['home']])
})
