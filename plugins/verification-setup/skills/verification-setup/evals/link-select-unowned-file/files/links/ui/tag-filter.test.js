import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'
import { openPage } from '../page.js'

test('흐름 ui/tag-filter — 태그 화면에서 고른 태그로 노트 화면을 거른다', async (t) => {
  const { client, close } = await startApi(world('tag-filter'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work'] })
  await client.notes.create({ title: 'Trip', tags: ['home'] })
  const app = await openPage(client)
  const { names } = await app.open('tags')
  assert.deepEqual(await app.open('notes', { tag: names[0] }), ['Plan'])
})
