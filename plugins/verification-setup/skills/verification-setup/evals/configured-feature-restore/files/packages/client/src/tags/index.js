export function tagsApi(request) {
  return {
    list: () => request('GET', '/tags'),
    async rename(id, name) {
      if (/\s/.test(name.trim())) {
        const { toLabel } = await import('./label.js')
        name = toLabel(name)
      }
      return request('PATCH', `/tags/${id}`, { name })
    },
    remove: (id) => request('DELETE', `/tags/${id}`),
  }
}
