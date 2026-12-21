export function normalizeTag(name) {
  return String(name).trim().toLowerCase()
}

export function validateTitle(title) {
  if (typeof title !== 'string' || title.trim() === '') return null
  return title.trim()
}
