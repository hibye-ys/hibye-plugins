export function cleanupEmpty(store, owner) {
  const empty = store.notes.listFor(owner).filter((n) => !n.title.trim())
  for (const n of empty) store.notes.remove(n.id)
  return empty.length
}
