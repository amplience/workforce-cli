export type ImportAction = 'created' | 'deleted' | 'failed' | 'none' | 'skipped' | 'updated'

export type ImportActionCounts = {
  created: number
  deleted: number
  failed: number
  skipped: number
  updated: number
}
