import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'
import { openPage } from '../page.js'

test('흐름 ui/notes-browse — 노트 화면에 만든 노트 제목이 보인다', async (t) => {
  const { client, close } = await startApi(world('notes-browse'))
  t.after(close)
  await client.notes.create({ title: 'Plan' })
  const app = await openPage(client)
  assert.deepEqual(await app.open('notes'), ['Plan'])
})
