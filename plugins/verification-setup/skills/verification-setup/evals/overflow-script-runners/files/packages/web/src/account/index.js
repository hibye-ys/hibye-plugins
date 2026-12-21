export function accountScreens(api, state) {
  return {
    'screen login'({ name, password }) {
      const res = api['POST /login']({ name, password })
      if (res.status !== 200) return { message: '이름이나 비밀번호가 틀렸다' }
      state.token = res.body.token
      return { message: `${name} 님 반갑다` }
    },
    'screen settings'({ theme }) {
      const res = api['PUT /settings']({ token: state.token, patch: { theme } })
      return res.status === 200 ? { theme: res.body.theme } : { message: '다시 로그인해라' }
    },
  }
}
