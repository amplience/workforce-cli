import {beforeEach, describe, expect, it} from 'vitest'

import type {AudienceImportResult} from './import.service.js'

import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'

describe('audiences import presenter', () => {
  describe('buildImportSummary', () => {
    it('counts results by action', () => {
      const results: AudienceImportResult[] = [
        {action: 'created', id: 'a', label: 'A'},
        {action: 'updated', id: 'b', label: 'B'},
        {action: 'failed', error: 'boom', label: 'D'},
      ]

      expect(buildImportSummary(results, {dryRun: false})).to.deep.equal({
        created: 1,
        dryRun: false,
        failed: 1,
        results,
        skipped: 0,
        total: 3,
        updated: 1,
      })
    })
  })

  describe('formatResultLines', () => {
    it('describes a created audience with its id', () => {
      expect(formatResultLines({action: 'created', id: 'aud-1', label: 'Young adults'}, false)).to.deep.equal([
        'Created audience "Young adults" (aud-1)',
      ])
    })

    it('describes an updated audience with its id', () => {
      expect(formatResultLines({action: 'updated', id: 'aud-1', label: 'Young adults'}, false)).to.deep.equal([
        'Updated audience "Young adults" (aud-1)',
      ])
    })

    it('describes a failed audience with its error', () => {
      expect(formatResultLines({action: 'failed', error: 'boom', label: 'Young adults'}, false)).to.deep.equal([
        'Failed to import audience "Young adults": boom',
      ])
    })

    it('describes an audience skipped for a duplicate label in the import file', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Young adults', reason: 'duplicate-import'}, false),
      ).to.deep.equal(['Skipped audience "Young adults" (appears more than once in the import file)'])
    })

    it('describes an audience skipped for a duplicate label on the hub', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Young adults', reason: 'duplicate-existing'}, false),
      ).to.deep.equal(['Skipped audience "Young adults" (more than one audience with this label exists on the hub)'])
    })

    it('prefixes lines with a dry-run marker', () => {
      expect(formatResultLines({action: 'created', id: 'aud-1', label: 'Young adults'}, true)).to.deep.equal([
        '[dry run] Created audience "Young adults" (aud-1)',
      ])
    })
  })

  describe('renderImportSummary', () => {
    let originalColumns: string | undefined

    beforeEach(() => {
      originalColumns = process.env.COLUMNS
      process.env.COLUMNS = '200'
      return () => {
        process.env.COLUMNS = originalColumns
      }
    })

    it('renders the summary table', () => {
      const summary = {created: 2, dryRun: false, failed: 1, results: [], skipped: 1, total: 4, updated: 0}
      expect(renderImportSummary(summary)).toMatchInlineSnapshot(`
        "
          ┌────────────────┬───────────────────────────────────────────┐
          │ Import summary │                                           │
          ├────────────────┼───────────────────────────────────────────┤
          │ Total          │ 4                                         │
          ├────────────────┼───────────────────────────────────────────┤
          │ Audiences      │ 2 created, 0 updated, 1 skipped, 1 failed │
          └────────────────┴───────────────────────────────────────────┘"
      `)
    })

    it('appends a dry-run note when dryRun is set', () => {
      const summary = {created: 2, dryRun: true, failed: 0, results: [], skipped: 0, total: 2, updated: 0}
      expect(renderImportSummary(summary)).to.contain('Dry run — no changes were made')
    })
  })
})
