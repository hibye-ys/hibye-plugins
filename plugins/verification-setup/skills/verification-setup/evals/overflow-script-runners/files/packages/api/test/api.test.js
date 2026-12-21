import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createStore } from '@memo/store'
import { createApi } from '../src/index.js'

const setup = () => {
  const store = createStore()
  store.users.add('mina', 'pw-mina')
  store.users.add('joon', 'pw-joon')
  const api = createApi(store)
  const token = (name) => api['POST /login']({ name, password: `pw-${name}` }).body.token
  return { api, token }
}

test('POST /login — 틀린 비밀번호는 401', () => {
  const { api } = setup()
  assert.equal(api['POST /login']({ name: 'mina', password: 'nope' }).status, 401)
})

test('DELETE /notes/{id} — 남의 노트는 404', () => {
  const { api, token } = setup()
  const id = api['POST /notes']({ token: token('mina'), title: '장보기' }).body.id
  assert.equal(api['DELETE /notes/{id}']({ token: token('joon'), id }).status, 404)
  assert.equal(api['GET /notes']({ token: token('mina') }).body.length, 1)
})
