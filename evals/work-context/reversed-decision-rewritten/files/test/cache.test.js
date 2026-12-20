import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCache } from '../src/cache.js'
test('넣은 값을 돌려준다', () => { const c = createCache(); c.set('a', 1); assert.equal(c.get('a'), 1) })
