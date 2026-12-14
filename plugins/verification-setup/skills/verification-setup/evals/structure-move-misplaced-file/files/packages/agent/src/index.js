import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const personaPath = join(import.meta.dirname, '..', '..', 'api', 'prompts', 'persona.md')

export function buildMessages(note) {
  const persona = readFileSync(personaPath, 'utf8').trim()
  return [
    { role: 'system', content: persona },
    { role: 'user', content: `제목: ${note.title}\n\n${note.body}` },
  ]
}

export function messagesFor(store, id) {
  const note = store.get(id)
  return note ? buildMessages(note) : null
}
