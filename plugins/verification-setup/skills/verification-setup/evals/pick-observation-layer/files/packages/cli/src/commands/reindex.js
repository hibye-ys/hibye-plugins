import { enqueue } from '@tagdesk/queue'

export function reindex(_args, { queueDir }) {
  enqueue(queueDir, { type: 'reindex' })
  return { code: 0, out: 'queued' }
}
