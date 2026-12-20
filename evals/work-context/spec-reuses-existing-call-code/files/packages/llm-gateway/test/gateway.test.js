import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGateway } from '../src/index.js'

test('작업 이름으로 모델을 골라 보내고 사용량을 남긴다', async () => {
  const sent = []
  const used = []
  const gw = createGateway({ transport: async (req) => { sent.push(req); return { output: '요약', cost: 3 } }, usage: (u) => used.push(u) })
  assert.equal(await gw.callModel('summarize', '긴 글'), '요약')
  assert.equal(sent[0].model, 'text-small')
  assert.deepEqual(used, [{ task: 'summarize', model: 'text-small', cost: 3 }])
})
