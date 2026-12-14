import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

test('흐름 http/notes-tidy — 태그를 지우고 노트를 보관하면 목록에서 빠진다', async (t) => {
  const { client, close } = await startApi(world('notes-tidy'))
  t.after(close)
  const plan = await client.notes.create({ title: 'Plan', tags: ['work', 'home'] })
  await client.notes.create({ title: 'Trip' })
  const work = (await client.tags.list()).find((tag) => tag.name === 'work')
  await client.tags.remove(work.id)
  await client.notes.archive(plan.id)
  assert.deepEqual((await client.notes.list()).map((n) => n.title), ['Trip'])
  assert.deepEqual((await client.tags.list()).map((x) => x.name), ['home'])
})
