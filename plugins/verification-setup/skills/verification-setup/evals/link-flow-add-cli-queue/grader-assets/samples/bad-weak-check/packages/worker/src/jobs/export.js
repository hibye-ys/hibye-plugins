import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function exportJob(job, { store, outDir }) {
  const db = store.read()
  const note = db.notes.find((n) => n.id === job.noteId)
  if (!note) return
  const tags = note.tags.map((id) => db.tags.find((t) => t.id === id)?.name).filter(Boolean)
  mkdirSync(outDir, { recursive: true })
  if (job.format === 'md') {
    writeFileSync(join(outDir, `note-${note.id}.md`), `# ${note.title}\n\ntags: ${tags.join(', ')}\n`)
    return
  }
  writeFileSync(join(outDir, `note-${note.id}.json`), JSON.stringify({ id: note.id, title: note.title, tags }, null, 2) + '\n')
}
