import { accountScreens } from './account/index.js'
import { notesScreens } from './notes/index.js'
import { tagsScreens } from './tags/index.js'

export function createScreens(api) {
  const state = { token: null }
  return { ...accountScreens(api, state), ...notesScreens(api, state), ...tagsScreens(api, state) }
}
