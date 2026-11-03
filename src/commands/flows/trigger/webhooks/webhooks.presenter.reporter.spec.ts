import {afterEach, describe, expect, it, vi} from 'vitest'

import {ImportReporter} from '../../../../lib/import/reporter.js'
import {createTriggerReporter} from './webhooks.presenter.js'

const shown = vi.hoisted(() => ({details: [] as ((frame: string) => string[]) | string[]}))

vi.mock('../../../../lib/progress.js', () => ({
  Spinner: class {
    setDetails(lines: ((frame: string) => string[]) | string[]) {
      shown.details = lines
    }

    start() {
      return this
    }

    stop() {}
  },
}))

function arrange() {
  shown.details = []
  const log = ImportReporter.open({header: 'test', logFile: undefined, mode: 'live', stderr() {}})
  return createTriggerReporter({dryRun: false, log, total: 3})
}

function lastRows(): string[] {
  return typeof shown.details === 'function' ? shown.details('⠋') : shown.details
}

describe('createTriggerReporter active runs', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('lists a run with its status, and updates the row as the status changes', () => {
    const reporter = arrange()

    reporter.onMatched('line 1', 'run-1', 'QUEUED')
    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'QUEUED'})
    expect(lastRows()).toEqual(['Run run-1 queued'])

    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'RUNNING'})
    expect(lastRows()).toEqual(['Run run-1 running'])

    reporter.onRunStatus({finished: true, runId: 'run-1', status: 'COMPLETE'})
    expect(lastRows()).toEqual([])
  })

  it('removes a run once it finishes, leaving the others', () => {
    const reporter = arrange()
    for (const id of ['run-1', 'run-2']) {
      reporter.onMatched(id, id, 'RUNNING')
      reporter.onRunStatus({finished: false, runId: id, status: 'RUNNING'})
    }

    reporter.onRunStatus({finished: true, runId: 'run-1', status: 'COMPLETE'})

    expect(lastRows()).toEqual(['Run run-2 running'])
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

    expect(lastRows()).toEqual([])
  })

  it('lists every run that has not finished', () => {
    const reporter = arrange()
    for (const id of ['run-1', 'run-2', 'run-3']) {
      reporter.onMatched(id, id, 'RUNNING')
      reporter.onRunStatus({finished: false, runId: id, status: 'RUNNING'})
    }

    expect(lastRows()).toEqual(['Run run-1 running', 'Run run-2 running', 'Run run-3 running'])
  })

  it('clears the list when it stops', () => {
    const reporter = arrange()
    reporter.onMatched('line 1', 'run-1', 'RUNNING')
    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'RUNNING'})

    reporter.stop()

    expect(lastRows()).toEqual([])
  })

  it('counts down to the next poll for runs above the active runs', () => {
    vi.useFakeTimers()
    const reporter = arrange()
    reporter.onMatched('line 1', 'run-1', 'RUNNING')
    reporter.onRunStatus({finished: false, runId: 'run-1', status: 'RUNNING'})

    reporter.onPollScheduled(2000)
    expect(lastRows()).toEqual(['⠋ Checking for runs in 2s', 'Run run-1 running'])

    vi.advanceTimersByTime(1000)
    expect(lastRows()[0]).toBe('⠋ Checking for runs in 1s')

    vi.advanceTimersByTime(1000)
    expect(lastRows()[0]).toBe('⠋ Checking for runs...')
  })

  it('shows no countdown once polling has stopped', () => {
    vi.useFakeTimers()
    const reporter = arrange()

    reporter.onPollScheduled(2000)
    reporter.onPollScheduled()

    expect(lastRows()).toEqual([])
  })
})
