import {describe, expect, it, vi} from 'vitest'

import {ImportReporter} from '../../../../lib/import/reporter.js'
import {createTriggerReporter} from './webhooks.presenter.js'

const shownRows = vi.hoisted(() => [] as string[][])

vi.mock('../../../../lib/progress.js', () => ({
  Spinner: class {
    setDetails(lines: string[]) {
      shownRows.push(lines)
    }

    start() {
      return this
    }

    stop() {}
  },
}))

function arrange(maxRows = 10) {
  shownRows.length = 0
  const log = ImportReporter.open({header: 'test', logFile: undefined, mode: 'live', stderr() {}})
  return createTriggerReporter({dryRun: false, log, maxRows, total: 3})
}

function lastRows(): string[] | undefined {
  return shownRows.at(-1)
}

describe('createTriggerReporter active runs', () => {
  it('lists a run that is matched while it is in progress, with its status as it changes', () => {
    const reporter = arrange()

    reporter.onMatched('line 1', 'run-1', 'RUNNING')
    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'RUNNING'})
    expect(lastRows()).toEqual(['Run run-1 matched - RUNNING'])

    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'WAITING'})
    expect(lastRows()).toEqual(['Run run-1 matched - WAITING'])
  })

  it('removes a run once it finishes, leaving the others', () => {
    const reporter = arrange()
    for (const id of ['run-1', 'run-2']) {
      reporter.onMatched(id, id, 'RUNNING')
      reporter.onRunStatus({finished: false, runId: id, status: 'RUNNING'})
    }

    reporter.onRunStatus({finished: true, runId: 'run-1', status: 'COMPLETE'})

    expect(lastRows()).toEqual(['Run run-2 matched - RUNNING'])
  })

  it('never lists a run that was already finished when it was matched', () => {
    const reporter = arrange()

    reporter.onMatched('line 1', 'run-1', 'COMPLETE')
    reporter.onRunStatus({finished: true, runId: 'run-1', status: 'COMPLETE'})

    expect(lastRows()).toEqual([])
  })

  it('ignores updates for runs this command did not match', () => {
    const reporter = arrange()

    reporter.onRunStatus({finished: false, runId: 'earlier-run', status: 'RUNNING'})

    expect(shownRows).toEqual([])
  })

  it('shows no more rows than the limit', () => {
    const reporter = arrange(2)
    for (const id of ['run-1', 'run-2', 'run-3']) {
      reporter.onMatched(id, id, 'RUNNING')
      reporter.onRunStatus({finished: false, runId: id, status: 'RUNNING'})
    }

    expect(lastRows()).toEqual(['Run run-1 matched - RUNNING', 'Run run-2 matched - RUNNING'])
  })

  it('clears the list when it stops', () => {
    const reporter = arrange()
    reporter.onMatched('line 1', 'run-1', 'RUNNING')
    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'RUNNING'})

    reporter.stop()

    expect(lastRows()).toEqual([])
  })
})
