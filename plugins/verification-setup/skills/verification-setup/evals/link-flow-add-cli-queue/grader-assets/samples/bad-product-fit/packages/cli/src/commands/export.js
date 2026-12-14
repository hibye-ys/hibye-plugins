import { enqueue } from '@tagdesk/queue'

const formats = ['json', 'md']

export function exportNote(args, { queueDir }) {
  const noteId = Number(args[0])
  const at = args.indexOf('--format')
  const format = at < 0 ? 'json' : args[at + 1]
  if (!Number.isInteger(noteId) || noteId <= 0) return { code: 2, out: 'usage: tagdesk export <noteId> [--format json|md]' }
  if (!formats.includes(format)) return { code: 2, out: `unknown format: ${format}` }
  enqueue(queueDir, { type: 'export', noteId, format })
  return { code: 0, out: format === 'md' ? 'queued md' : 'queued' }
}
