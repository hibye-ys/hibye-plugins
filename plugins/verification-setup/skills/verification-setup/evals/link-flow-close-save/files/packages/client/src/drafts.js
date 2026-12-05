export function draftsApi(request) {
  return {
    open(id) {
      let text = ''
      return {
        type(more) {
          text += more
        },
        close() {
          request('PUT', `/notes/${id}/draft`, { text }).catch(() => {})
        },
      }
    },
    get: (id) => request('GET', `/notes/${id}/draft`),
  }
}
