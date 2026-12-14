import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createWeb } from '../src/index.js'

const login = (web, name) => {
  web['POST /signup']({ name, password: `${name}-pw` })
  return web['POST /login']({ name, password: `${name}-pw` }).body.token
}

test('POST /login — 틀린 비밀번호는 401', () => {
  const web = createWeb()
  web['POST /signup']({ name: 'mina', password: 'pw-1' })
  assert.equal(web['POST /login']({ name: 'mina', password: 'pw-2' }).status, 401)
})

test('POST /notes — 토큰이 없으면 401', () => {
  assert.equal(createWeb()['POST /notes']({ title: '몰래' }).status, 401)
})

test('GET /notes — 내 노트만 제목 순으로 돌려준다', () => {
  const web = createWeb()
  const mina = login(web, 'mina')
  const joon = login(web, 'joon')
  web['POST /notes']({ token: mina, title: '장보기' })
  web['POST /notes']({ token: joon, title: '보고서' })
  web['POST /notes']({ token: mina, title: '가계부' })
  assert.deepEqual(web['GET /notes']({ token: mina }).body.map((n) => n.title), ['가계부', '장보기'])
})
