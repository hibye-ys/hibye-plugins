import { normalizeTag, validateTitle } from '@tagdesk/shared'
import { MAX_TAGS } from '../../../../ops/limits.mjs'

function tagIds(db, names = []) {
  return [...new Set(names.map(normalizeTag).filter(Boolean))].slice(0, MAX_TAGS).map((name) => {
    let tag = db.tags.find((t) => t.name === name)
    if (!tag) {
      tag = { id: ++db.seq, name }
      db.tags.push(tag)
    }
    return tag.id
  })
}

export function view(db, note) {
  return {
    id: note.id,
    title: note.title,
    tags: note.tags.map((id) => db.tags.find((t) => t.id === id).name),
    archived: note.archived,
  }
}

const notFound = { status: 404, body: { error: 'not found' } }

export const notesRoutes = [
  {
    method: 'GET',
    path: '/notes',
    handle({ store, query }) {
      const db = store.read()
      const archived = query.get('archived') === '1'
      const tag = query.get('tag')
      const notes = db.notes.filter((n) => n.archived === archived).map((n) => view(db, n))
      return { status: 200, body: tag ? notes.filter((n) => n.tags.includes(normalizeTag(tag))) : notes }
    },
  },
  {
    method: 'POST',
    path: '/notes',
    handle({ store, body }) {
      const title = validateTitle(body.title)
      if (!title) return { status: 400, body: { error: 'title required' } }
      return store.update((db) => {
        const note = { id: ++db.seq, title, tags: [], archived: false }
        note.tags = tagIds(db, body.tags)
        db.notes.push(note)
        return { status: 201, body: view(db, note) }
      })
    },
  },
  {
    method: 'GET',
    path: '/notes/:id',
    handle({ store, params }) {
      const db = store.read()
      const note = db.notes.find((n) => n.id === Number(params.id))
      return note ? { status: 200, body: view(db, note) } : notFound
    },
  },
  {
    method: 'POST',
    path: '/notes/:id/archive',
    handle({ store, params }) {
      return store.update((db) => {
        const note = db.notes.find((n) => n.id === Number(params.id))
        if (!note) return notFound
        note.archived = true
        return { status: 200, body: view(db, note) }
      })
    },
  },
]
