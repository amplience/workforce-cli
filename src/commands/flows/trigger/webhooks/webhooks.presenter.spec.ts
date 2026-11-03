import {describe, expect, it} from 'vitest'

import type {TriggerSummary} from './webhooks.service.js'

import {renderSummary} from './webhooks.presenter.js'

const summary: TriggerSummary = {
  elapsedMs: 125_000,
  failed: 3,
  outputsCollected: 5,
  outputsMissing: 1,
  pausedMs: 30_000,
  rateLimited: 1,
  retried: 2,
  sent: 4,
  succeeded: 6,
}

describe('renderSummary', () => {
  it('shows only this run for a first session', () => {
    expect(
      renderSummary({
        earlier: {completed: 0, failed: 0, inProgress: 0},
        session: 1,
        summary,
        thisRun: {completed: 3, failed: 1, inProgress: 0},
      }),
    ).toMatchInlineSnapshot(`
      "
        ┌───────────────┬───────┐
        │   This run    │       │
        ├───────────────┼───────┤
        │ Triggered     │ 4     │
        ├───────────────┼───────┤
        │ Completed     │ 3     │
        ├───────────────┼───────┤
        │ Failed        │ 1     │
        ├───────────────┼───────┤
        │ Still running │ 0     │
        ├───────────────┼───────┤
        │ Retried       │ 2     │
        ├───────────────┼───────┤
        │ Time paused   │ 30s   │
        ├───────────────┼───────┤
        │ Elapsed       │ 2m 5s │
        └───────────────┴───────┘"
    `)
  })

  it('shows what earlier sessions did separately, and the session number', () => {
    expect(
      renderSummary({
        earlier: {completed: 5, failed: 2, inProgress: 1},
        session: 3,
        summary,
        thisRun: {completed: 3, failed: 1, inProgress: 0},
      }),
    ).toMatchInlineSnapshot(`
      "
        ┌───────────────┬───────┐
        │   This run    │       │
        ├───────────────┼───────┤
        │ Session       │ 3     │
        ├───────────────┼───────┤
        │ Triggered     │ 4     │
        ├───────────────┼───────┤
        │ Completed     │ 3     │
        ├───────────────┼───────┤
        │ Failed        │ 1     │
        ├───────────────┼───────┤
        │ Still running │ 0     │
        ├───────────────┼───────┤
        │ Retried       │ 2     │
        ├───────────────┼───────┤
        │ Time paused   │ 30s   │
        ├───────────────┼───────┤
        │ Elapsed       │ 2m 5s │
        └───────────────┴───────┘

        ┌───────────────┬───┐
        │ Earlier runs  │   │
        ├───────────────┼───┤
        │ Completed     │ 5 │
        ├───────────────┼───┤
        │ Failed        │ 2 │
        ├───────────────┼───┤
        │ Still running │ 1 │
        └───────────────┴───┘"
    `)
  })

  it('shows how much output was collected when collecting', () => {
    expect(
      renderSummary({
        collecting: true,
        earlier: {completed: 0, failed: 0, inProgress: 0},
        summary,
        thisRun: {completed: 3, failed: 1, inProgress: 0},
      }),
    ).toMatchInlineSnapshot(`
      "
        ┌─────────────────────┬───────┐
        │      This run       │       │
        ├─────────────────────┼───────┤
        │ Triggered           │ 4     │
        ├─────────────────────┼───────┤
        │ Completed           │ 3     │
        ├─────────────────────┼───────┤
        │ Failed              │ 1     │
        ├─────────────────────┼───────┤
        │ Still running       │ 0     │
        ├─────────────────────┼───────┤
        │ Outputs collected   │ 5     │
        ├─────────────────────┼───────┤
        │ Runs without output │ 1     │
        ├─────────────────────┼───────┤
        │ Retried             │ 2     │
        ├─────────────────────┼───────┤
        │ Time paused         │ 30s   │
        ├─────────────────────┼───────┤
        │ Elapsed             │ 2m 5s │
        └─────────────────────┴───────┘"
    `)
  })

  it('shows the earlier table, and no session number, when the command had nothing to do', () => {
    expect(
      renderSummary({
        earlier: {completed: 8, failed: 2, inProgress: 0},
        summary: {...summary, elapsedMs: 0, pausedMs: 0, rateLimited: 0, retried: 0, sent: 0},
        thisRun: {completed: 0, failed: 0, inProgress: 0},
      }),
    ).toMatchInlineSnapshot(`
      "
        ┌───────────────┬────┐
        │   This run    │    │
        ├───────────────┼────┤
        │ Triggered     │ 0  │
        ├───────────────┼────┤
        │ Completed     │ 0  │
        ├───────────────┼────┤
        │ Failed        │ 0  │
        ├───────────────┼────┤
        │ Still running │ 0  │
        ├───────────────┼────┤
        │ Retried       │ 0  │
        ├───────────────┼────┤
        │ Time paused   │ 0s │
        ├───────────────┼────┤
        │ Elapsed       │ 0s │
        └───────────────┴────┘

        ┌───────────────┬───┐
        │ Earlier runs  │   │
        ├───────────────┼───┤
        │ Completed     │ 8 │
        ├───────────────┼───┤
        │ Failed        │ 2 │
        ├───────────────┼───┤
        │ Still running │ 0 │
        └───────────────┴───┘"
    `)
  })

  it('ends the table for this run with the state folder and the log file', () => {
    expect(
      renderSummary({
        earlier: {completed: 0, failed: 0, inProgress: 0},
        logFile: '/tmp/trigger.log',
        session: 1,
        stateDir: '/tmp/state/run-1',
        summary,
        thisRun: {completed: 3, failed: 1, inProgress: 0},
      }),
    ).toMatchInlineSnapshot(`
      "
        ┌───────────────┬──────────────────┐
        │   This run    │                  │
        ├───────────────┼──────────────────┤
        │ Triggered     │ 4                │
        ├───────────────┼──────────────────┤
        │ Completed     │ 3                │
        ├───────────────┼──────────────────┤
        │ Failed        │ 1                │
        ├───────────────┼──────────────────┤
        │ Still running │ 0                │
        ├───────────────┼──────────────────┤
        │ Retried       │ 2                │
        ├───────────────┼──────────────────┤
        │ Time paused   │ 30s              │
        ├───────────────┼──────────────────┤
        │ Elapsed       │ 2m 5s            │
        ├───────────────┼──────────────────┤
        │ State folder  │ /tmp/state/run-1 │
        ├───────────────┼──────────────────┤
        │ Log file      │ /tmp/trigger.log │
        └───────────────┴──────────────────┘"
    `)
  })

  it('leaves out the state folder in a dry run, which keeps no state on disk', () => {
    const output = renderSummary({
      dryRun: true,
      earlier: {completed: 0, failed: 0, inProgress: 0},
      logFile: '/tmp/trigger.log',
      stateDir: '/tmp/state/run-1',
      summary,
      thisRun: {completed: 0, failed: 1, inProgress: 0},
    })

    expect(output).not.toContain('State folder')
    expect(output).toContain('Log file')
  })
})
