import {beforeEach, describe, expect, it} from 'vitest'

import type {TemplateImportResult} from './import.service.js'

import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'

describe('custom-templates import presenter', () => {
  describe('buildImportSummary', () => {
    it('counts results by action', () => {
      const results: TemplateImportResult[] = [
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
    it('describes a created template with its id', () => {
      expect(formatResultLines({action: 'created', id: 'tmpl-1', label: 'My Template'}, false)).to.deep.equal([
        'Created template "My Template" (tmpl-1)',
      ])
    })

    it('describes an updated template with its id', () => {
      expect(formatResultLines({action: 'updated', id: 'tmpl-1', label: 'My Template'}, false)).to.deep.equal([
        'Updated template "My Template" (tmpl-1)',
      ])
    })

    it('describes a failed template with its error', () => {
      expect(formatResultLines({action: 'failed', error: 'boom', label: 'My Template'}, false)).to.deep.equal([
        'Failed to import template "My Template": boom',
      ])
    })

    it('describes a template skipped for a duplicate label in the import file', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'My Template', reason: 'duplicate-import'}, false),
      ).to.deep.equal(['Skipped template "My Template" (appears more than once in the import file)'])
    })

    it('describes a template skipped for a duplicate label on the hub', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'My Template', reason: 'duplicate-existing'}, false),
      ).to.deep.equal(['Skipped template "My Template" (more than one template with this label exists on the hub)'])
    })

    it('prefixes lines with a dry-run marker', () => {
      expect(formatResultLines({action: 'created', id: 'tmpl-1', label: 'My Template'}, true)).to.deep.equal([
        '[dry run] Created template "My Template" (tmpl-1)',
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
          │ Templates      │ 2 created, 0 updated, 1 skipped, 1 failed │
          └────────────────┴───────────────────────────────────────────┘"
      `)
    })

    it('appends a dry-run note when dryRun is set', () => {
      const summary = {created: 2, dryRun: true, failed: 0, results: [], skipped: 0, total: 2, updated: 0}
      expect(renderImportSummary(summary)).to.contain('Dry run — no changes were made')
    })
  })
})
