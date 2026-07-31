import {beforeEach, describe, expect, it} from 'vitest'

import type {BrandImportResult} from './import.service.js'

import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'

describe('brands import presenter', () => {
  describe('buildImportSummary', () => {
    it('counts results by action and carries the tones-created count', () => {
      const results: BrandImportResult[] = [
        {action: 'created', id: 'a', label: 'A'},
        {action: 'updated', id: 'b', label: 'B'},
        {action: 'failed', error: 'boom', label: 'D'},
      ]

      expect(buildImportSummary(results, {dryRun: false, tonesCreated: 2, tonesUpdated: 1})).to.deep.equal({
        created: 1,
        dryRun: false,
        failed: 1,
        results,
        skipped: 0,
        tonesCreated: 2,
        tonesUpdated: 1,
        total: 3,
        updated: 1,
      })
    })
  })

  describe('formatResultLines', () => {
    it('describes a created brand with its id', () => {
      expect(formatResultLines({action: 'created', id: 'brand-1', label: 'Acme Voice'}, false)).to.deep.equal([
        'Created brand "Acme Voice" (brand-1)',
      ])
    })

    it('describes a failed brand with its error', () => {
      expect(formatResultLines({action: 'failed', error: 'boom', label: 'Acme Voice'}, false)).to.deep.equal([
        'Failed to import brand "Acme Voice": boom',
      ])
    })

    it('describes a brand skipped for a duplicate label in the import file', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Acme Voice', reason: 'duplicate-import'}, false),
      ).to.deep.equal(['Skipped brand "Acme Voice" (appears more than once in the import file)'])
    })

    it('describes a brand skipped for a duplicate label on the hub', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Acme Voice', reason: 'duplicate-existing'}, false),
      ).to.deep.equal(['Skipped brand "Acme Voice" (more than one brand with this label exists on the hub)'])
    })

    it('describes a brand skipped for an ambiguous tone label in the import file', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Acme Voice', reason: 'tone-duplicate-import'}, false),
      ).to.deep.equal(['Skipped brand "Acme Voice" (its tone label refers to more than one tone in the import file)'])
    })

    it('describes a brand skipped for a tone label duplicated on the hub', () => {
      expect(
        formatResultLines({action: 'skipped', label: 'Acme Voice', reason: 'tone-duplicate-existing'}, false),
      ).to.deep.equal(['Skipped brand "Acme Voice" (its tone label matches more than one tone on the hub)'])
    })

    it('prefixes lines with a dry-run marker', () => {
      expect(formatResultLines({action: 'updated', id: 'brand-1', label: 'Acme Voice'}, true)).to.deep.equal([
        '[dry run] Updated brand "Acme Voice" (brand-1)',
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

    it('renders the summary table without a tones row when none were created', () => {
      const summary = {
        created: 2,
        dryRun: false,
        failed: 1,
        results: [],
        skipped: 1,
        tonesCreated: 0,
        tonesUpdated: 0,
        total: 4,
        updated: 0,
      }
      expect(renderImportSummary(summary)).toMatchInlineSnapshot(`
        "
          ┌────────────────┬───────────────────────────────────────────┐
          │ Import summary │                                           │
          ├────────────────┼───────────────────────────────────────────┤
          │ Total          │ 4                                         │
          ├────────────────┼───────────────────────────────────────────┤
          │ Brands         │ 2 created, 0 updated, 1 skipped, 1 failed │
          └────────────────┴───────────────────────────────────────────┘"
      `)
    })

    it('includes a tones-created row when dependencies were created', () => {
      const summary = {
        created: 2,
        dryRun: false,
        failed: 0,
        results: [],
        skipped: 0,
        tonesCreated: 3,
        tonesUpdated: 0,
        total: 2,
        updated: 0,
      }
      expect(renderImportSummary(summary)).to.contain('Tones created')
    })

    it('includes a tones-updated row when dependencies were updated', () => {
      const summary = {
        created: 0,
        dryRun: false,
        failed: 0,
        results: [],
        skipped: 0,
        tonesCreated: 0,
        tonesUpdated: 2,
        total: 1,
        updated: 1,
      }
      expect(renderImportSummary(summary)).to.contain('Tones updated')
    })

    it('appends a dry-run note when dryRun is set', () => {
      const summary = {
        created: 2,
        dryRun: true,
        failed: 0,
        results: [],
        skipped: 0,
        tonesCreated: 0,
        tonesUpdated: 0,
        total: 2,
        updated: 0,
      }
      expect(renderImportSummary(summary)).to.contain('Dry run — no changes were made')
    })
  })
})
