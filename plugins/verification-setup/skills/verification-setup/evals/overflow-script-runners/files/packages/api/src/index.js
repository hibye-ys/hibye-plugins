import { accountRoutes } from './account/index.js'
import { notesRoutes } from './notes/index.js'
import { tagsRoutes } from './tags/index.js'

export function createApi(store) {
  const sessions = new Map()
  return { ...accountRoutes(store, sessions), ...notesRoutes(store, sessions), ...tagsRoutes(store, sessions) }
}
