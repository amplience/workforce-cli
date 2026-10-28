import type {ImportRecord} from '../backup/import-record.js'
import type {OrchestrateOptions} from './orchestrate.js'
import type {ImportReporter} from './reporter.js'

import {countsLine} from './counts.js'
import {snapshotPlanned} from './snapshot.js'

type OrchestrationHooks = Pick<OrchestrateOptions, 'onResult' | 'onStageEnd' | 'onStagePlanned' | 'onStageStart'>

/**
 * The reporting and backup callbacks every staged import passes to `orchestrate`. When resolving only,
 * dependencies are matched by label against the target hub - never created or updated - so there is
 * nothing for a pre-import backup snapshot to record.
 */
export function createOrchestrationHooks(options: {
  record: ImportRecord
  reporter: ImportReporter
  resolveOnly: boolean
}): OrchestrationHooks {
  const {record, reporter, resolveOnly} = options
  const [present, past] = resolveOnly ? ['Resolving', 'Resolved'] : ['Importing', 'Imported']

  return {
    onResult(kind, outcome, spinner) {
      record.record(kind, outcome)
      reporter.outcome({
        failed: outcome.action === 'failed',
        lines: reporter.outcomeLines(outcome.label ?? '', kind, outcome),
        spinner,
      })
    },
    onStageEnd(kind, total, counts) {
      reporter.attachSpinner()
      reporter.toTerminalAndLog(`${past} ${total} ${kind}(s): ${countsLine(counts)}`)
    },
    onStagePlanned: resolveOnly
      ? undefined
      : (kind, existingEntities, spinner) => snapshotPlanned({existingEntities, kind, record, reporter, spinner}),
    onStageStart(kind, total, spinner) {
      reporter.attachSpinner(spinner)
      reporter.toTerminalAndLog(`${present} ${total} ${kind}(s)...`)
    },
  }
}
