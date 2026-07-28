export type ImportAction = 'created' | 'failed' | 'none' | 'skipped' | 'updated'

export type ImportActionCounts = {
  created: number
  failed: number
  skipped: number
  updated: number
}

export type ImportResult = {
  action: ImportAction
  error?: string
  id?: string
  label: string
  reason?: string
}

export type ImportSummary<TResult extends ImportResult = ImportResult> = {
  counts: ImportActionCounts
  dryRun: boolean
  results: TResult[]
  total: number
}
