export function notesScreens(api, state) {
  return {
    'screen notes.list'({ remove } = {}) {
      if (remove) api['DELETE /notes/{id}']({ token: state.token, id: remove })
      const res = api['GET /notes']({ token: state.token })
      return { titles: res.status === 200 ? res.body.map((n) => n.title) : [] }
    },
    'screen notes.new'({ title }) {
      const res = api['POST /notes']({ token: state.token, title })
      return res.status === 201 ? { id: res.body.id } : { message: '제목을 적어라' }
    },
  }
}
