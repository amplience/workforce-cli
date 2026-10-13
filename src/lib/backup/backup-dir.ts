import {homedir} from 'node:os'
import path from 'node:path'

const BACKUPS_DIR = path.join('.amplience', 'workforce', 'backups')

/** The root directory every profile's import backups are written under. */
export function getBackupRoot(): string {
  return path.join(homedir(), BACKUPS_DIR)
}

/**
 * Turn a raw path segment into a safe directory name: lowercase, alphanumerics
 * and hyphens only. Defence in depth — profile names are already validated
 * kebab-case slugs and command ids are compile-time constants — but a
 * directory name built from either must never be able to escape the backups
 * root (e.g. via `..` or a path separator).
 */
export function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '')

  return slug === '' ? 'unnamed' : slug
}

/**
 * The directory a single import run's backup is written to: unique per run
 * (timestamped) so successive imports never collide or overwrite each other.
 */
export function buildBackupDir(root: string, profileName: string, commandId: string, now: Date): string {
  const timestamp = now.toISOString().replaceAll(/[.:]/g, '-')
  return path.join(root, slugify(profileName), `${timestamp}-${slugify(commandId)}`)
}
