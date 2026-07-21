import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {InstanceImportResult} from '../../../../types/extensions.js'

import {buildImportSummary, formatResultLines, renderImportSummary} from './import.presenter.js'

describe('import presenter', () => {
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
  })

  afterEach(() => {
    process.env.COLUMNS = originalColumns
  })

  describe('buildImportSummary', () => {
    it('tallies instance actions and omits dependency counts without dependencies', () => {
      const results: InstanceImportResult[] = [
        {action: 'created', label: 'A'},
        {action: 'updated', label: 'B'},
        {action: 'failed', error: 'boom', label: 'C'},
      ]

      const summary = buildImportSummary(results, {dryRun: false, withDependencies: false})

      expect(summary.total).toBe(3)
      expect(summary.instances).toEqual({created: 1, failed: 1, skipped: 0, updated: 1})
      expect(summary.extensions).toBeUndefined()
      expect(summary.releases).toBeUndefined()
    })

    it('tallies extension and release actions when dependencies are resolved', () => {
      const results: InstanceImportResult[] = [
        {action: 'created', extension: {action: 'created'}, label: 'A', release: {action: 'created'}},
        {action: 'updated', extension: {action: 'none'}, label: 'B', release: {action: 'skipped'}},
      ]

      const summary = buildImportSummary(results, {dryRun: false, withDependencies: true})

      // `none` is a no-op and must not be counted.
      expect(summary.extensions).toEqual({created: 1, failed: 0, skipped: 0, updated: 0})
      expect(summary.releases).toEqual({created: 1, failed: 0, skipped: 1, updated: 0})
    })
  })

  describe('formatResultLines', () => {
    it('describes a created instance with its id', () => {
      const lines = formatResultLines({action: 'created', id: 'inst-1', label: 'My Instance'}, false)

      expect(lines).toEqual(['Created instance "My Instance" (inst-1)'])
    })

    it('prefixes lines in dry-run mode and includes dependency lines', () => {
      const result: InstanceImportResult = {
        action: 'created',
        extension: {action: 'created'},
        label: 'My Instance',
        release: {action: 'skipped', reason: 'release is published and cannot be updated'},
      }

      const lines = formatResultLines(result, true)

      expect(lines).toEqual([
        '[dry run] Created extension for "My Instance"',
        '[dry run] Skipped release for "My Instance" — release is published and cannot be updated',
        '[dry run] Created instance "My Instance"',
      ])
    })

    it('describes a failed instance with its error', () => {
      const lines = formatResultLines({action: 'failed', error: 'boom', label: 'My Instance'}, false)

      expect(lines).toEqual(['Failed to import instance "My Instance": boom'])
    })
  })

  describe('renderImportSummary', () => {
    it('renders a summary without dependency rows', () => {
      const summary = buildImportSummary([{action: 'created', label: 'A'}], {dryRun: false, withDependencies: false})

      expect(renderImportSummary(summary)).toMatchInlineSnapshot(`
        "
          ┌────────────────┬───────────────────────────────────────────┐
          │ Import summary │                                           │
          ├────────────────┼───────────────────────────────────────────┤
          │ Total          │ 1                                         │
          ├────────────────┼───────────────────────────────────────────┤
          │ Instances      │ 1 created, 0 updated, 0 skipped, 0 failed │
          └────────────────┴───────────────────────────────────────────┘"
      `)
    })

    it('appends a dry-run notice', () => {
      const summary = buildImportSummary([{action: 'created', label: 'A'}], {dryRun: true, withDependencies: false})

      expect(renderImportSummary(summary)).toContain('Dry run — no changes were made')
    })
  })
})
