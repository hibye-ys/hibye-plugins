import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { main } from '../src/index.js'

function env() {
  const dir = mkdtempSync(join(tmpdir(), 'tagdesk-cli-'))
  return { queueDir: join(dir, 'queue'), dataFile: join(dir, 'data.json') }
}
const queued = (e) => readdirSync(e.queueDir).map((f) => JSON.parse(readFileSync(join(e.queueDir, f), 'utf8')))

test('cli init — 빈 저장소를 만든다', async () => {
  const e = env()
  assert.deepEqual(await main(['init'], e), { code: 0, out: 'initialized' })
  assert.deepEqual(JSON.parse(readFileSync(e.dataFile, 'utf8')), { notes: [], tags: [], seq: 0 })
})

test('cli export — 노트 내보내기 작업을 큐에 넣는다', async () => {
  const e = env()
  assert.deepEqual(await main(['export', '7'], e), { code: 0, out: 'queued' })
  assert.deepEqual(queued(e), [{ type: 'export', noteId: 7, format: 'json' }])
})

test('cli reindex — 다시 세기 작업을 큐에 넣는다', async () => {
  const e = env()
  assert.deepEqual(await main(['reindex'], e), { code: 0, out: 'queued' })
  assert.deepEqual(queued(e), [{ type: 'reindex' }])
  assert.equal(existsSync(e.dataFile), false)
})
