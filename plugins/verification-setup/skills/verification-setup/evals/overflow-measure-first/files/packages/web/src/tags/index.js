export function tagsScreens(api, state) {
  return {
    'screen tags.edit'({ id, tags }) {
      const res = api['PUT /notes/{id}/tags']({ token: state.token, id, tags })
      return res.status === 200 ? { tags: res.body.tags } : { message: '고칠 수 없는 노트' }
    },
    'screen tags.list'() {
      const res = api['GET /tags']({ token: state.token })
      return { tags: res.status === 200 ? res.body : [] }
    },
  }
}
