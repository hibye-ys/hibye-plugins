import { draftsApi } from './drafts.js'
import { notesApi } from './notes.js'
import { makeRequest } from './request.js'
import { tagsApi } from './tags/index.js'

export function createClient(baseUrl) {
  const request = makeRequest(baseUrl)
  return { notes: notesApi(request), tags: tagsApi(request), drafts: draftsApi(request) }
}
