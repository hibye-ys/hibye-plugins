import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { convert } from '../src/convert.js'

test('convert — 단위마다 맞는 값이고 모르는 단위는 거절한다', () => {
  for (const [value, from, to, want] of [
    [1, 'kg', 'g', 1000],
    [2, 'lb', 'g', 907.18],
    [500, 'g', 'lb', 1.1],
  ]) assert.equal(convert(value, from, to), want)
  assert.throws(() => convert(1, 'g', 'stone'), /모르는 단위: stone/)
})

test('unitconv — 바꾼 값을 출력한다', () => {
  assert.equal(execFileSync(process.execPath, ['src/cli.js', '2', 'lb', 'g'], { encoding: 'utf8' }).trim(), '907.18')
})
