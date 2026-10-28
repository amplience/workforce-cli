import type {ImportRecordSummary} from '../lib/backup/import-record.js'
import type {ImportOutcome} from '../lib/import/importer.js'

export type ImportAction = 'created' | 'deleted' | 'failed' | 'none' | 'skipped' | 'updated'

export type ImportActionCounts = {
  created: number
  deleted: number
  failed: number
  skipped: number
  updated: number
}

/** A generic single-entity import summary. */
export type GenericImportSummary = {
  backup?: ImportRecordSummary
  counts: ImportActionCounts
  dryRun: boolean
  outcomes: ImportOutcome[]
  total: number
}

/** A combined import summary: the entities plus any dependencies imported alongside them. */
export type DependencyImportSummary = {
  backup?: ImportRecordSummary
  counts: ImportActionCounts
  dependencies: Record<string, ImportActionCounts>
  dryRun: boolean
  total: number
}

/** An `importAllStages` summary: every entity kind imported, keyed by kind — there is no single "main" entity. */
export type AllStagesImportSummary = {
  backup?: ImportRecordSummary
  counts: Record<string, ImportActionCounts>
  dryRun: boolean
  total: number
}
