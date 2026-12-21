import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

test('흐름 http/notes-create — 태그를 달아 만든 노트가 목록에 보인다', async (t) => {
  const { client, close } = await startApi(world('notes-create'))
  t.after(close)
  const made = await client.notes.create({ title: 'Plan', tags: [' work', 'work', 'home'] })
  assert.deepEqual(await client.notes.list(), [{ id: made.id, title: 'Plan', tags: ['work', 'home'], archived: false }])
})
