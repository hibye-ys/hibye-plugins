import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'
import { openPage } from '../page.js'

test('흐름 ui/tags-rename — 태그 화면에서 바꾼 이름이 태그 화면에 보인다', async (t) => {
  const { client, close } = await startApi(world('tags-rename'))
  t.after(close)
  await client.notes.create({ title: 'Plan', tags: ['work'] })
  const app = await openPage(client)
  const screen = await app.open('tags')
  const [tag] = await client.tags.list()
  await screen.rename(tag.id, 'job')
  assert.deepEqual((await app.open('tags')).names, ['job'])
})
