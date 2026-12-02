import { normalizeTag } from '@tagdesk/shared'

export function reindexJob(_job, { store }) {
  store.update((db) => {
    for (const tag of db.tags) {
      tag.name = normalizeTag(tag.name)
      tag.count = db.notes.filter((n) => n.tags.includes(tag.id)).length
    }
  })
}
