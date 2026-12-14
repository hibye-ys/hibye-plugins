export function createTags(notes) {
  return {
    set(id, tags) {
      const note = notes.get(id)
      if (!note) return null
      note.tags = [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].sort()
      return note
    },
    all(owner) {
      return [...new Set(notes.listFor(owner).flatMap((n) => n.tags))].sort()
    },
  }
}
