import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGateway } from '@shop/llm-gateway'
import { summarizeReviews } from '../src/summarize.js'

test('리뷰를 summarize 작업으로 보낸다', async () => {
  const sent = []
  const gateway = createGateway({ transport: async (req) => { sent.push(req); return { output: '좋다는 평이 많다', cost: 1 } }, usage: () => {} })
  assert.equal(await summarizeReviews([{ text: '좋아요' }], { gateway }), '좋다는 평이 많다')
  assert.equal(sent[0].provider, 'anthropic')
})
