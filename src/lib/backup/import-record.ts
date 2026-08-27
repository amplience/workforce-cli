import path from 'node:path'

import type {ImportActionCounts} from '../../types/import.js'
import type {EntityKind, EntityRef} from '../dependencies/entity-kinds.js'
import type {ExportFormat} from '../export.js'
import type {ImportOutcome} from '../import/importer.js'
import type {JournalPrevious} from './journal.js'
import type {BackupManifest} from './manifest.js'

import {prepareOutputDir, writeDependencies, type WrittenFile} from '../dependencies/dependency-writer.js'
import {ENTITY_FILE_BASENAME} from '../dependencies/entity-kinds.js'
import {emptyCounts, tally} from '../import/counts.js'
import {buildBackupDir, getBackupRoot} from './backup-dir.js'
import {JOURNAL_FILENAME, RunJournal} from './journal.js'
import {MANIFEST_VERSION, writeManifest} from './manifest.js'

export type ImportRecordOptions = {
  /** The redacted argv the command was invoked with. */
  argv: string[]
  bin: string
  cliVersion: string
  /** The oclif command id (e.g. "flows import"), used both for the manifest and the restore command. */
  commandId: string
  /** The main entity kind this command imports, used to build the restore command's `--file`. */
  entityKind: EntityKind
  format: ExportFormat
  hubId: string
  /** Overrides the default timestamped directory (`--backup-dir`). */
  overrideDir?: string
  profile: string
  snapshot: Snapshotter
}

export type ImportRecordSummary = {
  counts: ImportActionCounts
  dir: string
  /** Human-readable lines describing where the backup went and how to restore it. */
  hint: string[]
  snapshots: Record<string, number>
}

export type SnapshotOutcome = {
  /** Refs that could not be captured (e.g. already deleted). */
  missing: EntityRef[]
  written: WrittenFile[]
}

export type SnapshotProgress = {
  index: number
  label?: string
  ref: EntityRef
  total: number
}

/** Resolves a fixed set of entity refs to their current (pre-change) state. */
export type Snapshotter = (
  refs: EntityRef[],
  onProgress?: (progress: Omit<SnapshotProgress, 'label'>) => void,
) => Promise<{collection: Map<EntityKind, Map<string, unknown>>; missing: EntityRef[]}>

const NO_SNAPSHOT: SnapshotOutcome = {missing: [], written: []}

/**
 * Owns one import run's backup: pre-change snapshots of every entity the run
 * overwrites (in the same per-kind layout a dependency export writes) plus an
 * append-only journal of every applied operation. `disabled()` is a null
 * object for `--dry-run` and `--no-backup` runs, so callers never branch on
 * whether backups are enabled.
 */
export class ImportRecord {
  private readonly collection = new Map<EntityKind, Map<string, unknown>>()
  private readonly counts: ImportActionCounts = emptyCounts()
  private readonly extension: 'json' | 'jsonl'
  private readonly journal: RunJournal
  private readonly seen = new Set<string>()
  private readonly snapshotCounts: Partial<Record<EntityKind, number>> = {}

  private constructor(
    readonly dir: string | undefined,
    private readonly options: ImportRecordOptions | undefined,
  ) {
    this.extension = options?.format === 'json' ? 'json' : 'jsonl'
    this.journal = dir === undefined ? RunJournal.disabled() : RunJournal.open(dir)
  }

  /** A no-op record for `--dry-run` and `--no-backup` runs. */
  static disabled(): ImportRecord {
    return new ImportRecord(undefined, undefined)
  }

  /**
   * Prepare a fresh backup directory (creating it, or erroring if a supplied
   * one is not empty) and open its journal. Throws before anything is
   * imported, so a caller that treats backup failures as fatal never mutates
   * the hub without one.
   */
  static async open(options: ImportRecordOptions): Promise<ImportRecord> {
    const dir = options.overrideDir ?? buildBackupDir(getBackupRoot(), options.profile, options.commandId, new Date())
    await prepareOutputDir(dir)
    return new ImportRecord(dir, options)
  }

  /** Write the manifest, close the journal, and return a summary — `undefined` when disabled. */
  async finish(): Promise<ImportRecordSummary | undefined> {
    await this.journal.close()

    if (this.dir === undefined || this.options === undefined) {
      return undefined
    }

    const {dir, options} = this
    const snapshots: Record<string, number> = {...this.snapshotCounts}
    const {lines, restoreCommand} = this.buildHint(dir, options, snapshots)

    const manifest: BackupManifest = {
      argv: options.argv,
      cliVersion: options.cliVersion,
      commandId: options.commandId,
      counts: this.counts,
      createdAt: new Date().toISOString(),
      format: options.format,
      hubId: options.hubId,
      journal: JOURNAL_FILENAME,
      profile: options.profile,
      restore: restoreCommand,
      snapshots,
      version: MANIFEST_VERSION,
    }

    await writeManifest(dir, manifest)

    return {counts: this.counts, dir, hint: lines, snapshots}
  }

  /** Record one applied operation in the journal, linking it to its snapshot when it overwrote one. */
  record(kind: string, outcome: ImportOutcome): void {
    if (this.dir === undefined) {
      return
    }

    tally(this.counts, outcome.action)
    this.journal.record(kind, outcome, this.previousFor(kind, outcome))
  }

  /**
   * Snapshot the existing entities an import stage is about to overwrite,
   * merging them into this run's accumulated per-kind collection and
   * rewriting the affected files — so a kind snapshotted across more than one
   * stage (e.g. a flow imported both as a top-level item and as another
   * flow's dependency) is never clobbered by a narrower, later write.
   */
  async snapshot(
    kind: EntityKind,
    entities: ReadonlyArray<{id: string; label?: string}>,
    onProgress?: (progress: SnapshotProgress) => void,
  ): Promise<SnapshotOutcome> {
    if (this.dir === undefined || this.options === undefined) {
      return NO_SNAPSHOT
    }

    const refs: EntityRef[] = entities
      .filter((entity) => !this.seen.has(entity.id))
      .map((entity) => ({id: entity.id, kind}))
    if (refs.length === 0) {
      return NO_SNAPSHOT
    }

    for (const ref of refs) {
      this.seen.add(ref.id)
    }

    const labels = new Map(entities.map((entity) => [entity.id, entity.label]))
    const {collection, missing} = await this.options.snapshot(refs, (progress) => {
      onProgress?.({...progress, label: labels.get(progress.ref.id)})
    })

    for (const [entityKind, entitiesById] of collection) {
      const merged = this.collection.get(entityKind) ?? new Map<string, unknown>()
      for (const [id, entity] of entitiesById) {
        merged.set(id, entity)
      }

      this.collection.set(entityKind, merged)
    }

    const written = await writeDependencies(this.dir, this.collection, this.options.format)

    // `collection` accumulates every kind snapshotted so far this run, so `written` always
    // covers all of them — only report the kinds whose count actually changed here, otherwise
    // every later stage would re-report every earlier kind's backup as if it just happened.
    const changed: WrittenFile[] = []
    for (const file of written) {
      if (this.snapshotCounts[file.kind] !== file.count) {
        changed.push(file)
      }

      this.snapshotCounts[file.kind] = file.count
    }

    return {missing, written: changed}
  }

  private buildHint(
    dir: string,
    options: ImportRecordOptions,
    snapshots: Record<string, number>,
  ): {lines: string[]; restoreCommand: string} {
    if (Object.keys(snapshots).length === 0) {
      return {
        lines: [`No existing entities were overwritten; nothing to restore. The run journal was saved to ${dir}.`],
        restoreCommand: '',
      }
    }

    if (snapshots[options.entityKind] === undefined) {
      return {
        lines: [
          `Some referenced entities were backed up to ${dir}.`,
          `Restore them by importing the relevant snapshot file(s) with the appropriate CLI import command(s) (some kinds are only imported as dependencies and may not have a standalone import command).`,
        ],
        restoreCommand: '',
      }
    }

    const file = path.join(dir, `${ENTITY_FILE_BASENAME[options.entityKind]}.${this.extension}`)
    const logFile = path.join(dir, 'restore.log')
    const restoreCommand = `${options.bin} ${options.commandId} --profile ${options.profile} --file ${file} --with-dependencies --dependencies-dir ${dir} --log-file ${logFile}`

    return {
      lines: [`Backed up entities that will be overwritten to ${dir}.`, 'Restore them with:', `  ${restoreCommand}`],
      restoreCommand,
    }
  }

  private previousFor(kind: string, outcome: ImportOutcome): JournalPrevious | undefined {
    if (outcome.action !== 'updated' || outcome.targetId === undefined) {
      return undefined
    }

    if (this.snapshotCounts[kind as EntityKind] === undefined) {
      return undefined
    }

    return {file: `${ENTITY_FILE_BASENAME[kind as EntityKind]}.${this.extension}`, id: outcome.targetId}
  }
}
