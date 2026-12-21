import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 notes-list — 내 노트만 보인다', () => {
  const { screens, api } = boot()
  const joon = api['POST /login']({ name: 'joon', password: 'pw-joon' }).body.token
  api['POST /notes']({ token: joon, title: '보고서' })
  screens['screen notes.new']({ title: '장보기' })
  assert.deepEqual(screens['screen notes.list']().titles, ['장보기'])
})
