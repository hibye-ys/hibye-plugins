import { normalizeTag } from '@tagdesk/shared'

export function pickTags(names) {
  return [...new Set(names.map(normalizeTag))].filter(Boolean)
}
