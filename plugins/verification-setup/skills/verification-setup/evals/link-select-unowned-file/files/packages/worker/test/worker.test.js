import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { enqueue } from '@tagdesk/queue'
import { openStore } from '@tagdesk/store'
import { runOnce } from '../src/index.js'

process.env.TAGDESK_MODEL ??= 'fake'

function world() {
  const dir = mkdtempSync(join(tmpdir(), 'tagdesk-worker-'))
  const w = { queueDir: join(dir, 'queue'), dataFile: join(dir, 'data.json'), outDir: join(dir, 'out') }
  openStore(w.dataFile).write({
    notes: [{ id: 1, title: 'Plan', tags: [3], archived: false }, { id: 2, title: 'Trip', tags: [3, 4], archived: false }],
    tags: [{ id: 3, name: 'Work' }, { id: 4, name: 'home' }],
    seq: 4,
  })
  return w
}

test('job export — 노트를 JSON 파일로 쓴다', () => {
  const w = world()
  enqueue(w.queueDir, { type: 'export', noteId: 2 })
  assert.deepEqual(runOnce(w), [{ type: 'export', ok: true }])
  assert.equal(readFileSync(join(w.outDir, 'note-2.json'), 'utf8'), '{\n  "id": 2,\n  "title": "Trip",\n  "tags": [\n    "Work",\n    "home"\n  ],\n  "summary": "(요약)"\n}\n')
})

test('job reindex — 태그 이름을 정규화하고 태그마다 노트 수를 센다', () => {
  const w = world()
  enqueue(w.queueDir, { type: 'reindex' })
  runOnce(w)
  assert.deepEqual(openStore(w.dataFile).read().tags, [{ id: 3, name: 'work', count: 2 }, { id: 4, name: 'home', count: 1 }])
})
