#!/usr/bin/env node
import { convert } from './convert.js'

const [, , value, from, to] = process.argv
try {
  console.log(String(convert(Number(value), from, to)))
} catch (e) {
  console.error(e.message)
  process.exit(1)
}
