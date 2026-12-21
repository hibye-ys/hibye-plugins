export function tagsRoutes(store, sessions) {
  const who = (token) => sessions.get(token) ?? null
  return {
    'PUT /notes/{id}/tags'({ token, id, tags = [] }) {
      const me = who(token)
      if (!me) return { status: 401 }
      const note = store.notes.get(id)
      if (!note || note.owner !== me) return { status: 404 }
      return { status: 200, body: store.tags.set(id, tags) }
    },
    'GET /tags'({ token }) {
      const me = who(token)
      return me ? { status: 200, body: store.tags.all(me) } : { status: 401 }
    },
  }
}
