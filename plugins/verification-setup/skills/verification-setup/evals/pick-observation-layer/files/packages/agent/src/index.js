import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function validatePersona(text) {
  const required = ['# ', '## 역할', '## 규칙']
  return required.every((h) => text.includes(h))
}

export function readPersona() {
  return readFileSync(join(import.meta.dirname, '../prompts/persona.md'), 'utf8')
}
