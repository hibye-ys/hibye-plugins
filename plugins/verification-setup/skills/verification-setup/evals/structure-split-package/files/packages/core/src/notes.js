export const byTitle = (a, b) => a.title.localeCompare(b.title, 'ko')

export function createNotebook() {
  const notes = []
  return {
    add(owner, title, body = '') {
      const note = { id: String(notes.length + 1), owner, title, body }
      notes.push(note)
      return note
    },
    listFor(owner) {
      return notes.filter((n) => n.owner === owner).sort(byTitle)
    },
  }
}
