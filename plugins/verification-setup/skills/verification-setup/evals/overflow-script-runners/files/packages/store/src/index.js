import { createNotes } from './notes.js'
import { createTags } from './tags.js'
import { createUsers } from './users.js'

export function createStore() {
  const notes = createNotes()
  return { notes, tags: createTags(notes), users: createUsers() }
}
