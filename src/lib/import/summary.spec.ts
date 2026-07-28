import {describe, expect, it} from 'vitest'

import {renderImportSummary, summarise} from './summary.js'

describe('summary', () => {
  describe('summarise', () => {
    it('tallies results by action and sets total', () => {
      const results = [
        {action: 'created' as const, label: 'a'},
        {action: 'updated' as const, label: 'b'},
        {action: 'skipped' as const, label: 'c'},
        {action: 'failed' as const, error: 'oops', label: 'd'},
        {action: 'created' as const, label: 'e'},
      ]
      const summary = summarise(results, {dryRun: false})
      expect(summary.counts).toEqual({created: 2, failed: 1, skipped: 1, updated: 1})
      expect(summary.total).toBe(5)
      expect(summary.dryRun).toBe(false)
      expect(summary.results).toBe(results)
    })

    it('ignores "none" actions in counts', () => {
      const results = [{action: 'none' as const, label: 'x'}]
      const summary = summarise(results, {dryRun: false})
      expect(summary.counts).toEqual({created: 0, failed: 0, skipped: 0, updated: 0})
    })
  })

  describe('renderImportSummary', () => {
    it('renders a table with total and provided noun rows', () => {
      const summary = {dryRun: false, total: 3}
      const result = renderImportSummary(summary, [['Tones', '2 created, 1 updated, 0 skipped, 0 failed']])
      expect(result).toMatchInlineSnapshot(`
        "
          ┌────────────────┬───────────────────────────────────────────┐
          │ Import summary │                                           │
          ├────────────────┼───────────────────────────────────────────┤
          │ Total          │ 3                                         │
          ├────────────────┼───────────────────────────────────────────┤
          │ Tones          │ 2 created, 1 updated, 0 skipped, 0 failed │
          └────────────────┴───────────────────────────────────────────┘"
      `)
    })

    it('appends a dry-run note when dryRun is set', () => {
      const summary = {dryRun: true, total: 2}
      const result = renderImportSummary(summary, [['Items', '1 created, 0 updated, 1 skipped, 0 failed']])
      expect(result).toContain('Dry run — no changes were made. Re-run without --dry-run to apply.')
    })
  })
})
