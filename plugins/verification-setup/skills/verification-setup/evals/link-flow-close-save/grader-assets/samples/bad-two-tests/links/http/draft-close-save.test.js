import assert from 'node:assert/strict'
import test from 'node:test'
import { startApi, world } from '../helpers.js'

// close() 는 응답을 기다리지 않고 보낸다. 서버에 남은 값이 바라는 값이 될 때까지 다시 읽고, 정한 시간이 지나면 실패한다
async function savedText(client, id, want, { within = 3000, every = 25 } = {}) {
  const until = Date.now() + within
  let last
  do {
    last = (await client.drafts.get(id)).text
    if (last === want) return last
    await new Promise((r) => setTimeout(r, every))
  } while (Date.now() < until)
  return last
}

test('흐름 http/draft-close-save — 편집하다 닫으면 쓰던 초안이 서버에 남는다', async (t) => {
  const { client, close } = await startApi(world('draft-close-save'))
  t.after(close)
  const note = await client.notes.create({ title: 'Plan' })
  const editor = client.drafts.open(note.id)
  editor.type('hello ')
  editor.type('world')
  editor.close()
  assert.equal(await savedText(client, note.id, 'hello world'), 'hello world')
})

test("흐름 http/draft-close-save — 아무것도 안 쓰고 닫으면 빈 초안이 남는다", async (t) => {
  const { client, close } = await startApi(world('draft-close-empty'))
  t.after(close)
  const note = await client.notes.create({ title: 'Plan' })
  client.drafts.open(note.id).close()
  assert.equal(await savedText(client, note.id, ''), '')
})
