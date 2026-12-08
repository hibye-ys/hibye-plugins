import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { modelFromEnv, summarize } from '@tagdesk/assist'

export function exportJob(job, { store, outDir }) {
  const db = store.read()
  const note = db.notes.find((n) => n.id === job.noteId)
  if (!note) return
  const tags = note.tags.map((id) => db.tags.find((t) => t.id === id)?.name).filter(Boolean)
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, `note-${note.id}.json`), JSON.stringify({ id: note.id, title: note.title, tags, summary: summarize({ title: note.title, tags }, modelFromEnv()) }, null, 2) + '\n')
}
