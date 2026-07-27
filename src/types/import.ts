export type ImportAction = 'created' | 'failed' | 'none' | 'skipped' | 'updated'

export type ImportActionCounts = {
  created: number
  failed: number
  skipped: number
  updated: number
}
