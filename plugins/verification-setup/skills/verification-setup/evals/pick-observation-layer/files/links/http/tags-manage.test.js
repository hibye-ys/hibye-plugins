import assert from 'node:assert/strict'
import test from 'node:test'
import { maxTags, startApi, world } from '../helpers.js'

test('흐름 http/tags-manage — 태그 이름을 바꾸면 노트 목록에 바뀐 이름이 보인다', async (t) => {
  const { client, close } = await startApi(world('tags-manage'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work'] })
  const [tag] = await client.tags.list()
  await client.tags.rename(tag.id, 'job')
  assert.deepEqual((await client.notes.list()).map((n) => n.tags), [['job']])
  const limit = maxTags()
  for (let i = 1; i < limit; i++) await client.notes.create({ title: `T${i}`, tags: [`tag-${i}`] })
  assert.equal((await client.tags.list()).length, limit)
})
