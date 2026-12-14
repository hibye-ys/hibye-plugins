import { byTitle } from '@memo/notes'

export function toMarkdown(notes) {
  return [...notes]
    .sort(byTitle)
    .map((n) => `## ${n.title}\n\n${n.body}\n`)
    .join('\n')
}
