import assert from 'node:assert/strict'
import test from 'node:test'
import { readPersona, validatePersona } from '@tagdesk/agent'

// 가짜 모델: 페르소나 문구는 보지 않고 고정 요약을 낸다
const fakeModel = () => '한 줄 요약'

test('흐름 http/summarize — 가짜 모델은 고정 요약을 낸다', () => {
  assert.equal(validatePersona(readPersona()), true)
  assert.equal(fakeModel(readPersona()), '한 줄 요약')
})
