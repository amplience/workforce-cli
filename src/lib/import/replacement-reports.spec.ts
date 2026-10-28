import {describe, expect, it} from 'vitest'

import {createReplacementTracker} from './content-transform.js'
import {
  buildReplacementReports,
  logAllReplacements,
  multipleMatchIssues,
  replacementIssues,
} from './replacement-reports.js'

describe('replacement-reports', () => {
  describe('buildReplacementReports', () => {
    it('derives unused mappings from what was replaced', () => {
      const tracker = createReplacementTracker()
      tracker.secrets.replaced.add('{{a}}')

      const reports = buildReplacementReports(
        tracker,
        [
          {from: '{{a}}', to: '1'},
          {from: '{{b}}', to: '2'},
        ],
        [{from: 'x', to: 'y'}],
      )

      expect([...reports.secrets.unused]).toEqual(['{{b}}'])
      expect([...reports.substitutions.unused]).toEqual(['x'])
    })
  })

  describe('replacementIssues', () => {
    it('returns nothing when every mapping behaved', () => {
      const reports = buildReplacementReports(createReplacementTracker(), [], [])

      expect(replacementIssues(reports)).toEqual([])
    })

    it('orders unresolved, unused then multiple, secrets before substitutions', () => {
      const tracker = createReplacementTracker()
      tracker.secrets.unresolved.add('{{a}}')
      tracker.substitutions.unresolved.add('b')
      tracker.secrets.multiple.add('{{c}}')
      tracker.substitutions.multiple.add('d')
      const reports = buildReplacementReports(tracker, [{from: '{{u}}', to: '1'}], [])

      expect(replacementIssues(reports).map((issue) => issue.message)).toEqual([
        '1 secret placeholder(s) could not be replaced. Continue anyway?',
        '1 substitution value(s) could not be replaced. Continue anyway?',
        '1 secret placeholder(s) were not used. Continue anyway?',
        '1 secret placeholder(s) matched more than once in the import data and will all be replaced. Continue anyway?',
        '1 substitution value(s) matched more than once in the import data and will all be replaced. Continue anyway?',
      ])
    })
  })

  describe('multipleMatchIssues', () => {
    it('only reports values matched more than once, substitutions first', () => {
      const tracker = createReplacementTracker()
      tracker.secrets.unresolved.add('{{a}}')
      tracker.secrets.multiple.add('{{c}}')
      tracker.substitutions.multiple.add('d')

      expect(multipleMatchIssues(tracker).map((issue) => issue.message)).toEqual([
        '1 substitution value(s) matched more than once in the import data and will all be replaced. Continue anyway?',
        '1 secret placeholder(s) matched more than once in the import data and will all be replaced. Continue anyway?',
      ])
    })
  })

  describe('logAllReplacements', () => {
    it('warns on the terminal and records replacements in the log only', () => {
      const tracker = createReplacementTracker()
      tracker.secrets.unresolved.add('{{a}}')
      tracker.substitutions.replaced.add('x')
      const terminal: string[] = []
      const log: string[] = []
      const reporter = {
        toLog: (messages: string[]) => log.push(...messages),
        toTerminalAndLog: (message: string) => terminal.push(message),
      }

      logAllReplacements(reporter as never, 'file.json', buildReplacementReports(tracker, [], []))

      expect(terminal).toEqual(['Secret {{a}} in file.json was not replaced by --secrets-file'])
      expect(log).toEqual(['Replaced Substitution "x" in file.json'])
    })
  })
})
