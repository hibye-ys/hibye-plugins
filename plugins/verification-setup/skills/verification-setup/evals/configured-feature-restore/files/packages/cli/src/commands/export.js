import { enqueue } from '@tagdesk/queue'

export function exportNote(args, { queueDir }) {
  const noteId = Number(args[0])
  if (!Number.isInteger(noteId) || noteId <= 0) return { code: 2, out: 'usage: tagdesk export <noteId>' }
  enqueue(queueDir, { type: 'export', noteId })
  return { code: 0, out: 'queued' }
}
