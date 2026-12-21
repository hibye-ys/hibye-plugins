export function createNotes() {
  const items = new Map()
  let next = 1
  return {
    add(owner, title) {
      const note = { id: String(next++), owner, title, tags: [] }
      items.set(note.id, note)
      return note
    },
    get(id) {
      return items.get(id) ?? null
    },
    remove(id) {
      return items.delete(id)
    },
    listFor(owner) {
      return [...items.values()].filter((n) => n.owner === owner)
    },
  }
}
