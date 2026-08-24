import {homedir} from 'node:os'
import path from 'node:path'

const BACKUPS_DIR = path.join('.amplience', 'workforce', 'backups')

export const BACKUP_DIR_MODE = 0o700
export const BACKUP_FILE_MODE = 0o600

/** Hub ids are base64 and can contain `/` and `+`, so they are never used raw as a path segment. */
function toPathSegment(value: string): string {
  const segment = value.replaceAll(/[^\w-]/g, '-')
  return segment === '' ? 'unknown-hub' : segment
}

export function hubBackupsDir(hubId: string): string {
  return path.join(homedir(), BACKUPS_DIR, toPathSegment(hubId))
}

export function defaultBackupDir(hubId: string, now: Date = new Date()): string {
  return path.join(hubBackupsDir(hubId), now.toISOString().replaceAll(':', '-'))
}
