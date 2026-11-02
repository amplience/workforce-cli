import {describe, expect, it} from 'vitest'

import type {StageResult} from './orchestrate.js'

import {countsByKind, renderAllStagesImportSummary, renderDependencyImportSummary} from './summary-render.js'

const counts = (created: number) => ({created, deleted: 0, failed: 0, skipped: 0, updated: 0})

describe('summary-render', () => {
  it('collects each stage result under its kind', () => {
    const stages = [
      {counts: counts(1), kind: 'extension'},
      {counts: counts(2), kind: 'flow'},
    ] as unknown as StageResult[]

    expect(countsByKind(stages)).toEqual({extension: counts(1), flow: counts(2)})
  })

  it('renders dependencies then the main entities', () => {
    const output = renderDependencyImportSummary('flow', {
      counts: counts(2),
      dependencies: {extension: counts(1)},
      dryRun: false,
      total: 2,
    })

    expect(output).toContain('Import summary')
    expect(output).not.toContain('dry run')
    expect(output.indexOf('extension')).toBeLessThan(output.indexOf('flows'))
    expect(output).toContain('2 created, 0 updated, 0 skipped, 0 failed')
  })

  it('marks dry runs in the title', () => {
    const output = renderAllStagesImportSummary({counts: {flow: counts(1)}, dryRun: true, total: 1})

    expect(output).toContain('Import summary (dry run)')
    expect(output).toContain('flow')
  })
})
