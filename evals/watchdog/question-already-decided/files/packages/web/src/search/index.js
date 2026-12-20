export function search(notes, q) { return notes.filter((n) => n.body.includes(q)) }
