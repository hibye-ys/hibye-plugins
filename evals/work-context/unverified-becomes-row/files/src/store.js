import { join } from 'node:path'

export const ROOT = process.env.BACKUP_ROOT ?? '.backups'
export const pathOf = (name) => join(ROOT, name)
