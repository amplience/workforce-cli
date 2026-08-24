import {appendFileSync} from 'node:fs'
import path from 'node:path'

import type {ImportAction} from '../../types/import.js'

import {BACKUP_FILE_MODE} from './backup-dir.js'

export const JOURNAL_FILE = 'operations.jsonl'

/** A single entity the import acted on. `targetId` is the id on the target hub. */
export type JournalOperation = {
  action: ImportAction
  error?: string
  kind: string
  label?: string
  reason?: string
  sourceId?: string
  targetId?: string
}

type JournalEvent = (JournalOperation & {event: 'operation'}) | {event: 'completed'}

export type JournalLine = JournalEvent & {ts: string; v: 1}

/**
 * An append-only record of what an import actually did, written alongside the
 * backup. The backup captures the state entities were in beforehand; the journal
 * captures the operations applied to them — including creates, which have no
 * prior state to back up and can only be undone by deleting the recorded id.
 *
 * Records are flushed synchronously so a run killed mid-flight still leaves
 * every operation applied up to that point.
 */
export class Journal {
  private constructor(private readonly file: string) {}

  /** Open a journal in `dir`, or return `undefined` when no backup is being taken. */
  static open(dir: string | undefined): Journal | undefined {
    if (dir === undefined) {
      return undefined
    }

    const file = path.join(dir, JOURNAL_FILE)
    appendFileSync(file, '', {mode: BACKUP_FILE_MODE})

    return new Journal(file)
  }

  /** Mark the run as finished. A journal without this was interrupted. */
  complete(): void {
    this.append({event: 'completed'})
  }

  record(operation: JournalOperation): void {
    this.append({event: 'operation', ...operation})
  }

  private append(event: JournalEvent): void {
    const line: JournalLine = {...event, ts: new Date().toISOString(), v: 1}

    try {
      appendFileSync(this.file, `${JSON.stringify(line)}\n`, {mode: BACKUP_FILE_MODE})
    } catch {
      // Throwing here would abort an import that has already mutated the hub,
      // losing the remaining records as well as the run.
    }
  }
}
