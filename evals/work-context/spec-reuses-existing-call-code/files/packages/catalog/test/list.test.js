import { test } from 'node:test'
import assert from 'node:assert/strict'
import { listProducts } from '../src/list.js'
test('사진 없는 상품은 image 가 null', () => assert.equal(listProducts([{ id: 1, name: '컵', category: '주방' }])[0].image, null))
