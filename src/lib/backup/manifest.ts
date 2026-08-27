import {readFile, writeFile} from 'node:fs/promises'
import path from 'node:path'

import type {ImportActionCounts} from '../../types/import.js'
import type {ExportFormat} from '../export.js'

/** The manifest schema version. Bump when the shape changes incompatibly. */
export const MANIFEST_VERSION = 1

/** The record of a single import run's backup: what it captured and how to restore it. */
export type BackupManifest = {
  /** The redacted argv the command was invoked with. */
  argv: string[]
  cliVersion: string
  /** The oclif command id (e.g. "flows import"). */
  commandId: string
  /** Totals across every operation the run applied, including creates (never backed up). */
  counts: ImportActionCounts
  createdAt: string
  /** The serialisation used for the snapshot files. */
  format: ExportFormat
  hubId: string
  /** The journal file name, relative to this manifest's directory. */
  journal: string
  profile: string
  /** The exact command that restores the entities this run overwrote. */
  restore: string
  /** The number of pre-change entities snapshotted, per kind. */
  snapshots: Record<string, number>
  version: typeof MANIFEST_VERSION
}

const MANIFEST_FILE = 'manifest.json'

/** Write the manifest to `dir/manifest.json`, pretty-printed. */
export async function writeManifest(dir: string, manifest: BackupManifest): Promise<void> {
  await writeFile(path.join(dir, MANIFEST_FILE), JSON.stringify(manifest, null, 2), 'utf8')
}

/** Read and parse a manifest previously written by {@link writeManifest}. */
export async function readManifest(dir: string): Promise<BackupManifest> {
  const contents = await readFile(path.join(dir, MANIFEST_FILE), 'utf8')
  return JSON.parse(contents) as BackupManifest
}
