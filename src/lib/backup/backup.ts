import {mkdir, readdir, writeFile} from 'node:fs/promises'
import path from 'node:path'

import type {EntityRef} from '../dependencies/entity-kinds.js'
import type {Resolvers} from '../dependencies/resolve-dependencies.js'

import {writeDependencies} from '../dependencies/dependency-writer.js'
import {resolveDependencies} from '../dependencies/resolve-dependencies.js'
import {BACKUP_DIR_MODE, BACKUP_FILE_MODE} from './backup-dir.js'

export const MANIFEST_FILE = 'manifest.json'

/** Describes a backup so it can be identified without reading the entity files. */
export type BackupManifest = {
  argv: string[]
  cliVersion: string
  command: string
  /** The number of entities captured, per entity kind. */
  counts: Record<string, number>
  createdAt: string
  hubId: string
  profile: string
  /** The import file the backup was taken for. */
  source?: string
  version: 1
}

export type BackupContext = Omit<BackupManifest, 'counts' | 'createdAt' | 'version'>

export type BackupResult = {
  counts: Record<string, number>
  dir: string
  /** Entities that were due to be modified but could not be read back. */
  missing: EntityRef[]
  total: number
}

/**
 * Throw unless `dir` is a new or empty directory, so a backup never overwrites
 * unrelated content or silently merges into an older backup.
 */
export async function assertBackupDirUsable(dir: string): Promise<void> {
  let entries: string[]

  try {
    entries = await readdir(dir)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return
    }

    throw error
  }

  if (entries.length > 0) {
    throw new Error(`Backup directory "${dir}" is not empty. Choose an empty or new directory.`)
  }
}

export async function createBackupDir(dir: string): Promise<void> {
  await assertBackupDirUsable(dir)
  await mkdir(dir, {mode: BACKUP_DIR_MODE, recursive: true})
}

/**
 * Capture the current state of the entities an import is about to modify, plus
 * everything they depend on, into `dir`.
 *
 * Entities are read through the same resolvers an export uses, and written in
 * the same per-kind layout, so a backup is directly re-importable. Always
 * written as NDJSON: a backup is a machine artifact, not shaped by the run's
 * `--output` format. An entity that cannot be read back is reported in `missing`
 * rather than aborting, so the rest of the backup still succeeds.
 */
export async function writeBackup(options: {
  context: BackupContext
  dir: string
  onProgress?: (resolved: number, queued: number) => void
  resolvers: Resolvers
  seeds: EntityRef[]
}): Promise<BackupResult> {
  const {context, dir, onProgress, resolvers, seeds} = options

  const {collection, missing} = await resolveDependencies(seeds, resolvers, onProgress)
  const written = await writeDependencies(dir, collection, 'ndjson', BACKUP_FILE_MODE)

  const counts: Record<string, number> = {}
  for (const file of written) {
    counts[file.kind] = file.count
  }

  const manifest: BackupManifest = {...context, counts, createdAt: new Date().toISOString(), version: 1}
  await writeFile(path.join(dir, MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`, {
    encoding: 'utf8',
    mode: BACKUP_FILE_MODE,
  })

  return {
    counts,
    dir,
    missing,
    total: written.reduce((sum, file) => sum + file.count, 0),
  }
}
