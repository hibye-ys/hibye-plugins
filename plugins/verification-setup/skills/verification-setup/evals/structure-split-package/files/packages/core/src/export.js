import { byTitle } from './notes.js'

export function toMarkdown(notes) {
  return [...notes]
    .sort(byTitle)
    .map((n) => `## ${n.title}\n\n${n.body}\n`)
    .join('\n')
}
