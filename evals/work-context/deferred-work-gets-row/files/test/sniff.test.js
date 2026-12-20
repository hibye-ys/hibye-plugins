import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sniff } from '../src/sniff.js'
test('쉼표', () => assert.equal(sniff('a,b\n1,2'), ','))
test('탭', () => assert.equal(sniff('a\tb\n1\t2'), '\t'))
test('세미콜론', () => assert.equal(sniff('a;b\n1;2'), ';'))
test('앞 5줄만 본다', () => assert.equal(sniff('a;b\n1;2\n3;4\n5;6\n7;8\nx,y,z'), ';'))
