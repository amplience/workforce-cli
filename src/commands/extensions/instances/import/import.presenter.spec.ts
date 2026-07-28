import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import type {DependencyImportOutcome, InstanceImportResult} from '../../../../types/extensions.js'
import type {ImportSummary} from '../../../../types/import.js'

import {buildInstanceSummary, formatResultLines, renderInstanceSummary} from './import.presenter.js'

function makeBase(results: InstanceImportResult[], dryRun = false): ImportSummary<InstanceImportResult> {
  const counts = {created: 0, failed: 0, skipped: 0, updated: 0}
  for (const r of results) {
    if (r.action !== 'none') counts[r.action]++
  }

  return {counts, dryRun, results, total: results.length}
}

describe('import presenter', () => {
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
  })

  afterEach(() => {
    process.env.COLUMNS = originalColumns
  })

  describe('buildInstanceSummary', () => {
    it('omits dependency counts without dependencies', () => {
      const results: InstanceImportResult[] = [
        {action: 'created', label: 'A'},
        {action: 'updated', label: 'B'},
        {action: 'failed', error: 'boom', label: 'C'},
      ]

      const summary = buildInstanceSummary(makeBase(results), {withDependencies: false})

      expect(summary.total).toBe(3)
      expect(summary.counts).toEqual({created: 1, failed: 1, skipped: 0, updated: 1})
      expect(summary.extensions).toBeUndefined()
      expect(summary.releases).toBeUndefined()
    })

    it('tallies extension and release actions when dependencies are resolved', () => {
      const results: InstanceImportResult[] = [
        {action: 'created', extension: {action: 'created'}, label: 'A', release: {action: 'created'}},
        {action: 'updated', extension: {action: 'none'}, label: 'B', release: {action: 'skipped'}},
      ]

      const summary = buildInstanceSummary(makeBase(results), {withDependencies: true})

      // `none` is a no-op and must not be counted.
      expect(summary.extensions).toEqual({created: 1, failed: 0, skipped: 0, updated: 0})
      expect(summary.releases).toEqual({created: 1, failed: 0, skipped: 1, updated: 0})
    })

    it('counts each unique extension and release outcome once, not once per instance', () => {
      const sharedExtension: DependencyImportOutcome = {action: 'updated', id: 'ext-1'}
      const sharedRelease: DependencyImportOutcome = {action: 'created', id: 'rel-1'}

      const results: InstanceImportResult[] = [
        {action: 'created', extension: sharedExtension, id: 'inst-1', label: 'A', release: sharedRelease},
        {action: 'created', extension: sharedExtension, id: 'inst-2', label: 'B', release: sharedRelease},
        {action: 'created', extension: sharedExtension, id: 'inst-3', label: 'C', release: sharedRelease},
      ]

      const summary = buildInstanceSummary(makeBase(results), {withDependencies: true})

      expect(summary.total).toBe(3)
      expect(summary.counts).toEqual({created: 3, failed: 0, skipped: 0, updated: 0})
      expect(summary.extensions).toEqual({created: 0, failed: 0, skipped: 0, updated: 1})
      expect(summary.releases).toEqual({created: 1, failed: 0, skipped: 0, updated: 0})
    })
  })

  describe('formatResultLines', () => {
    it('describes a created instance with its id', () => {
      const lines = formatResultLines({action: 'created', id: 'inst-1', label: 'My Instance'})

      expect(lines).toEqual(['Created instance "My Instance" (inst-1)'])
    })

    it('returns raw lines without dry-run prefix and includes dependency lines', () => {
      const result: InstanceImportResult = {
        action: 'created',
        extension: {action: 'created'},
        label: 'My Instance',
        release: {action: 'skipped', reason: 'release is published and cannot be updated'},
      }

      const lines = formatResultLines(result)

      expect(lines).toEqual([
        'Created extension for "My Instance"',
        'Skipped release for "My Instance" — release is published and cannot be updated',
        'Created instance "My Instance"',
      ])
    })

    it('shows entity label and id for extensions, releases, and instances', () => {
      const result: InstanceImportResult = {
        action: 'updated',
        extension: {action: 'updated', id: 'ext-abc'},
        extensionLabel: 'My Extension',
        id: 'inst-abc',
        label: 'My Instance',
        release: {action: 'updated', id: 'rel-abc'},
        releaseLabel: 'v1.0.0',
      }

      const lines = formatResultLines(result)

      expect(lines).toEqual([
        'Updated extension "My Extension" (ext-abc)',
        'Updated release "v1.0.0" (rel-abc)',
        'Updated instance "My Instance" (inst-abc)',
      ])
    })

    it('describes a failed instance with its error', () => {
      const lines = formatResultLines({action: 'failed', error: 'boom', label: 'My Instance'})

      expect(lines).toEqual(['Failed to import instance "My Instance": boom'])
    })
  })

  describe('renderInstanceSummary', () => {
    it('renders a summary without dependency rows', () => {
      const summary = buildInstanceSummary(makeBase([{action: 'created', label: 'A'}]), {withDependencies: false})

      expect(renderInstanceSummary(summary)).toMatchInlineSnapshot(`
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
      const summary = buildInstanceSummary(makeBase([{action: 'created', label: 'A'}], true), {withDependencies: false})

      expect(renderInstanceSummary(summary)).toContain('Dry run — no changes were made')
    })
  })
})
