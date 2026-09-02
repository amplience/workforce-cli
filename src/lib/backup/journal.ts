import {createWriteStream, mkdirSync, type WriteStream} from 'node:fs'
import path from 'node:path'

import type {ImportOutcome} from '../import/importer.js'

/** Where a journal entry's pre-image lives, so a future revert can restore it. */
export type JournalPrevious = {
  /** The snapshot file (relative to the run's backup dir) holding the pre-image. */
  file: string
  /** The pre-image entity's id within that file. */
  id: string
}

/** One applied operation, in the order it happened. */
export type JournalEntry = {
  action: ImportOutcome['action']
  at: string
  error?: string
  kind: string
  label?: string
  previous?: JournalPrevious
  reason?: string
  seq: number
  sourceId?: string
  targetId?: string
  v: 1
}

const JOURNAL_FILE = 'journal.jsonl'

/** The journal file name, relative to a run's backup directory. */
export const JOURNAL_FILENAME = JOURNAL_FILE

/**
 * An append-only, per-run log of every import operation actually applied, in
 * the order it happened. A future `revert` command replays it in reverse:
 * delete what was created, restore each update's `previous` snapshot. Never
 * throws — call sites are unaffected if writing lags, and `close()` surfaces
 * any stream error.
 */
export class RunJournal {
  private ended: Promise<void> | undefined
  private error: Error | undefined
  private seq = 0

  private constructor(private readonly stream: undefined | WriteStream) {
    stream?.on('error', (error: Error) => {
      this.error ??= error
    })
  }

  /** A no-op journal for `--no-backup` and `--dry-run` runs. */
  static disabled(): RunJournal {
    return new RunJournal(undefined)
  }

  /** Open (create) the journal file inside an already-prepared backup directory. */
  static open(dir: string): RunJournal {
    mkdirSync(dir, {recursive: true})
    return new RunJournal(createWriteStream(path.join(dir, JOURNAL_FILE), {flags: 'a'}))
  }

  /** The number of entries recorded so far. */
  get length(): number {
    return this.seq
  }

  /** Flush, close the underlying file descriptor, and surface any stream error. */
  close(): Promise<void> {
    if (this.stream === undefined) {
      return Promise.resolve()
    }

    this.ended ??= new Promise((resolve, reject) => {
      if (this.error !== undefined) {
        reject(this.error)
        return
      }

      const onClose = (): void => {
        this.stream?.off('error', onError)
        resolve()
      }

      const onError = (error: Error): void => {
        this.stream?.off('close', onClose)
        reject(error)
      }

      this.stream?.once('close', onClose)
      this.stream?.once('error', onError)
      this.stream?.end()
    })

    return this.ended
  }

  /** Append one operation. A no-op on a disabled journal. */
  record(kind: string, outcome: ImportOutcome, previous?: JournalPrevious): void {
    if (this.stream === undefined) {
      return
    }

    this.seq += 1

    const entry: JournalEntry = {action: outcome.action, at: new Date().toISOString(), kind, seq: this.seq, v: 1}
    if (outcome.error !== undefined) entry.error = outcome.error
    if (outcome.label !== undefined) entry.label = outcome.label
    if (outcome.reason !== undefined) entry.reason = outcome.reason
    if (outcome.sourceId !== undefined) entry.sourceId = outcome.sourceId
    if (outcome.targetId !== undefined) entry.targetId = outcome.targetId
    if (previous !== undefined) entry.previous = previous

    this.stream.write(`${JSON.stringify(entry)}\n`)
  }
}
