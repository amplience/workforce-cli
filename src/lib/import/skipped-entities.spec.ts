import {describe, expect, it} from 'vitest'

import type {ImportOutcome} from './importer.js'
import type {StageResult} from './orchestrate.js'

import {
  recordScannedItem,
  recordSkipped,
  recordSkippedOutcomes,
  reportSkippedOutcomes,
  reportStageResults,
  type SkippedEntities,
  skippedEntityRows,
  summariseSkipped,
  unresolvedReason,
} from './skipped-entities.js'

const dependency = {id: 'dep-1', kind: 'extension'} as const

describe('skipped-entities', () => {
  describe('recordSkipped', () => {
    it('groups unresolved references under the same kind and label', () => {
      const skipped: SkippedEntities = new Map()

      recordSkipped(skipped, {kind: 'flow', label: 'A'}, {dependency, reason: 'one'})
      recordSkipped(skipped, {kind: 'flow', label: 'A'}, {dependency, reason: 'two'})
      recordSkipped(skipped, {kind: 'flow', label: 'B'}, {dependency, reason: 'one'})

      expect(skipped.size).toBe(2)
      expect(skipped.get('flow\0A')?.reasons).toHaveLength(2)
    })
  })

  describe('recordSkippedOutcomes', () => {
    it('records skipped outcomes without a dependency, ignoring entities already recorded and other actions', () => {
      const skipped: SkippedEntities = new Map()
      recordSkipped(skipped, {kind: 'flow', label: 'Blocked'}, {dependency, reason: 'missing'})

      recordSkippedOutcomes(skipped, 'flow', [
        {action: 'skipped', label: 'Blocked', reason: 'has unresolved dependencies - extension "dep-1"'},
        {action: 'skipped', label: 'Broken', reason: 'The flow definition is not valid JSON'},
        {action: 'created', label: 'Fine'},
        {action: 'skipped', label: 'No reason'},
      ])

      expect([...skipped.keys()]).toEqual(['flow\0Blocked', 'flow\0Broken'])
      expect(skipped.get('flow\0Broken')?.reasons).toEqual([{reason: 'The flow definition is not valid JSON'}])
      expect(skipped.get('flow\0Blocked')?.reasons).toHaveLength(1)
    })

    it('is left out of the unresolved dependency summary and shown with a blank dependency in the table', () => {
      const skipped: SkippedEntities = new Map()
      recordSkippedOutcomes(skipped, 'flow', [{action: 'skipped', label: 'Broken', reason: 'bad json'}])

      expect(summariseSkipped(skipped)).toEqual({dependencyCount: 0, lines: []})
      expect(skippedEntityRows(skipped)).toEqual([['flow\nBroken', '', 'bad json']])
    })
  })

  describe('recordScannedItem', () => {
    it('records each reference against the entity it came from, with an empty reason by default', () => {
      const skipped: SkippedEntities = new Map()

      recordScannedItem(skipped, 'flow', [{...dependency, from: 'A'}])

      expect(skipped.get('flow\0A')?.reasons).toEqual([{dependency: {...dependency, from: 'A'}, reason: ''}])
    })
  })

  describe('unresolvedReason', () => {
    it.each([
      [undefined, 'not found in the dependency files'],
      [{action: 'skipped', reason: 'because'}, 'because'],
      [{action: 'failed', error: 'boom'}, 'import failed - boom'],
      [{action: 'created'}, 'could not be mapped to the target hub'],
    ])('explains %j', (outcome, expected) => {
      expect(unresolvedReason(outcome as ImportOutcome | undefined)).toBe(expected)
    })
  })

  describe('summariseSkipped', () => {
    it('lists each reference and counts distinct dependencies', () => {
      const skipped: SkippedEntities = new Map()
      recordSkipped(skipped, {kind: 'flow', label: 'A'}, {dependency, reason: 'missing'})
      recordSkipped(skipped, {kind: 'flow', label: 'B'}, {dependency, reason: 'missing'})

      expect(summariseSkipped(skipped)).toEqual({
        dependencyCount: 1,
        lines: [
          'Unresolved extension dependency "dep-1" in flow "A" - missing',
          'Unresolved extension dependency "dep-1" in flow "B" - missing',
        ],
      })
    })
  })

  describe('skippedEntityRows', () => {
    it('produces entity, dependency and reason columns', () => {
      const skipped: SkippedEntities = new Map()
      recordSkipped(skipped, {kind: 'flow', label: 'A'}, {dependency, reason: 'missing'})

      expect(skippedEntityRows(skipped)).toEqual([['flow\nA', 'extension\ndep-1', 'missing']])
    })
  })

  describe('reportSkippedOutcomes', () => {
    it('lists only skipped outcomes that have a reason on the terminal', () => {
      const terminal: string[] = []
      const reporter = {toTerminal: (message: string) => terminal.push(message)}
      const outcomes = [
        {action: 'skipped', label: 'A', reason: 'nope'},
        {action: 'skipped', reason: 'no label', sourceId: 'src-2'},
        {action: 'skipped', label: 'C'},
        {action: 'created', label: 'D'},
      ] as ImportOutcome[]

      reportSkippedOutcomes(reporter as never, 'webhook', outcomes)

      expect(terminal).toEqual(['Skipped webhook "A" - nope', 'Skipped webhook "src-2" - no label'])
    })
  })

  describe('reportStageResults', () => {
    it('reports skipped/failed items and records unresolved references discovered while running', () => {
      const terminal: string[] = []
      const both: string[] = []
      const reporter = {
        toTerminal: (message: string) => terminal.push(message),
        toTerminalAndLog: (message: string) => both.push(message),
      }
      const stages = [
        {
          counts: {created: 0, deleted: 0, failed: 1, skipped: 1, updated: 0},
          kind: 'flow',
          outcomes: [
            {action: 'skipped', label: 'A', reason: 'nope'},
            {action: 'failed', error: 'boom', label: 'B'},
          ],
          unresolved: [{...dependency, from: 'A'}],
        },
      ] as unknown as StageResult[]
      const skipped: SkippedEntities = new Map()

      reportStageResults(reporter as never, stages, new Map(), skipped)

      expect(terminal).toEqual(['Skipped flow "A" - nope', 'Failed to import flow "B" - boom'])
      expect(both).toEqual([
        'Unresolved extension dependency "dep-1" in flow "A" - not found in the dependency files',
      ])
      expect(skipped.get('flow\0A')?.reasons[0].reason).toBe('not found in the dependency files')
    })
  })
})
