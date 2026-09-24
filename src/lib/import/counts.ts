import type {ImportAction, ImportActionCounts} from '../../types/import.js'

export function emptyCounts(): ImportActionCounts {
  return {created: 0, deleted: 0, failed: 0, skipped: 0, updated: 0}
}

export function tally(counts: ImportActionCounts, action: ImportAction): void {
  if (action === 'none') {
    return
  }

  counts[action] += 1
}

export function countsLine(counts: ImportActionCounts): string {
  return `${counts.created} created, ${counts.updated} updated, ${counts.deleted} deleted, ${counts.skipped} skipped, ${counts.failed} failed`
}
