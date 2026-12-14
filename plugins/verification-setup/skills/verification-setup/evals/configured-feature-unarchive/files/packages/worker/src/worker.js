import { drain } from '@tagdesk/queue'
import { openStore } from '@tagdesk/store'
import { exportJob } from './jobs/export.js'
import { reindexJob } from './jobs/reindex.js'

export const handlers = { export: exportJob, reindex: reindexJob }

export function runOnce({ queueDir, dataFile, outDir }) {
  const store = openStore(dataFile)
  const done = []
  for (const job of drain(queueDir)) {
    const handler = handlers[job.type]
    if (handler) handler(job, { store, outDir })
    done.push({ type: job.type, ok: Boolean(handler) })
  }
  return done
}
