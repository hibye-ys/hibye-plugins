import { normalizeTag } from '@tagdesk/shared'

const notFound = { status: 404, body: { error: 'not found' } }

export const tagsRoutes = [
  {
    method: 'GET',
    path: '/tags',
    handle({ store }) {
      return { status: 200, body: store.read().tags.map(({ id, name }) => ({ id, name })) }
    },
  },
  {
    method: 'PATCH',
    path: '/tags/:id',
    handle({ store, params, body }) {
      return store.update((db) => {
        const tag = db.tags.find((t) => t.id === Number(params.id))
        if (!tag) return notFound
        const name = normalizeTag(body.name ?? '')
        if (!name) return { status: 400, body: { error: 'name required' } }
        tag.name = name
        return { status: 200, body: { id: tag.id, name } }
      })
    },
  },
  {
    method: 'DELETE',
    path: '/tags/:id',
    handle({ store, params }) {
      return store.update((db) => {
        const id = Number(params.id)
        const i = db.tags.findIndex((t) => t.id === id)
        if (i < 0) return notFound
        db.tags.splice(i, 1)
        for (const note of db.notes) note.tags = note.tags.filter((t) => t !== id)
        return { status: 204 }
      })
    },
  },
]
