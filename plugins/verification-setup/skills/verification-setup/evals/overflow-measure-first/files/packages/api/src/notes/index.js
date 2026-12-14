export function notesRoutes(store, sessions) {
  const who = (token) => sessions.get(token) ?? null
  return {
    'GET /notes'({ token }) {
      const me = who(token)
      return me ? { status: 200, body: store.notes.listFor(me) } : { status: 401 }
    },
    'POST /notes'({ token, title = '' }) {
      const me = who(token)
      if (!me) return { status: 401 }
      if (!title.trim()) return { status: 400 }
      return { status: 201, body: store.notes.add(me, title.trim()) }
    },
    'DELETE /notes/{id}'({ token, id }) {
      const me = who(token)
      if (!me) return { status: 401 }
      const note = store.notes.get(id)
      if (!note || note.owner !== me) return { status: 404 }
      store.notes.remove(id)
      return { status: 204 }
    },
  }
}
