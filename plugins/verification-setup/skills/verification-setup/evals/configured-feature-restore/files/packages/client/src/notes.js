export function notesApi(request) {
  return {
    list: ({ tag } = {}) => request('GET', tag ? `/notes?tag=${encodeURIComponent(tag)}` : '/notes'),
    async create({ title, tags = [] }) {
      if (tags.length) {
        const { pickTags } = await import('./tags/picker.js')
        tags = pickTags(tags)
      }
      return request('POST', '/notes', { title, tags })
    },
    archive: (id) => request('POST', `/notes/${id}/archive`),
  }
}
