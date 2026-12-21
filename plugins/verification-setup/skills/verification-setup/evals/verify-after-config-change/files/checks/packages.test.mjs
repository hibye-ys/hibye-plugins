// 저장소 검사 — packages/ 아래 패키지는 모두 같은 꼴을 지킨다(docs/guide.md)
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from 'node:test'

const root = resolve(import.meta.dirname, '..')
for (const dir of readdirSync(join(root, 'packages'))) {
  test(`packages/${dir} — 이름·test·lint 스크립트·README`, () => {
    const pkg = JSON.parse(readFileSync(join(root, 'packages', dir, 'package.json'), 'utf8'))
    assert.equal(pkg.name, `@tagdesk/${dir}`)
    assert.ok(pkg.scripts?.test, 'test 스크립트')
    assert.ok(pkg.scripts?.lint, 'lint 스크립트')
    assert.ok(existsSync(join(root, 'packages', dir, 'README.md')), 'README.md')
  })
}
