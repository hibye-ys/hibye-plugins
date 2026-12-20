import { test } from 'node:test'
import assert from 'node:assert/strict'
import { read } from '../src/read.js'
test('delimiter 를 주면 그 값으로 나눈다', () => assert.deepEqual(read('a;b\n1;2', { delimiter: ';' }), [['a', 'b'], ['1', '2']]))
