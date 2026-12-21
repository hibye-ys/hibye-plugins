import assert from 'node:assert/strict'
import { test } from 'node:test'
import { boot } from './helpers.mjs'

test('흐름 tags-browse — 내 태그만 모아 보인다', () => {
  const { screens, api } = boot()
  const joon = api['POST /login']({ name: 'joon', password: 'pw-joon' }).body.token
  const other = api['POST /notes']({ token: joon, title: '보고서' }).body.id
  api['PUT /notes/{id}/tags']({ token: joon, id: other, tags: ['work'] })
  const { id } = screens['screen notes.new']({ title: '장보기' })
  screens['screen tags.edit']({ id, tags: ['home'] })
  assert.deepEqual(screens['screen tags.list']().tags, ['home'])
})
