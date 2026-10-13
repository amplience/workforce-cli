import type {TriggerFailure, TriggerSummary} from './webhooks.service.js'

import {Spinner} from '../../../../lib/progress.js'
import {renderKeyValueTable} from '../../../../lib/table.js'

export function formatDuration(ms: number): string {
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) {
    return `${totalSeconds}s`
  }

  const minutes = Math.floor(totalSeconds / 60)
  return `${minutes}m ${totalSeconds % 60}s`
}

export function renderSummary(summary: TriggerSummary, inProgress = 0): string {
  const rows: Array<[string, string]> = [
    ['Succeeded', String(summary.succeeded)],
    ['Failed', String(summary.failed)],
    ['Retried', String(summary.retried)],
    ['Rate limited (429)', String(summary.rateLimited)],
    ['Time paused', formatDuration(summary.pausedMs)],
    ['Elapsed', formatDuration(summary.elapsedMs)],
  ]

  if (inProgress > 0) {
    rows.push(['Runs not finished', String(inProgress)])
  }

  return renderKeyValueTable('Summary', rows)
}

export type TriggerReporter = {
  onConcurrencyLimit: (status: {active: number; limit: number}) => void
  onFailure: (failure: TriggerFailure) => void
  onHourlyLimit: (waitMs: number) => void
  onProgress: (summary: TriggerSummary) => void
  onRateLimited: (waitMs: number) => void
  onWaitingForRuns: (status: {active: number}) => void
  stop: () => void
}

/** Progress and failures go to stderr via the spinner so stdout stays clean for the summary. */
export function createTriggerReporter(
  total: number,
  initial?: Pick<TriggerSummary, 'failed' | 'succeeded'>,
): TriggerReporter {
  const statusText = (summary: Pick<TriggerSummary, 'failed' | 'succeeded'>): string =>
    `Triggering webhook: ${summary.succeeded + summary.failed}/${total} (${summary.succeeded} succeeded, ${summary.failed} failed)`

  const spinner = new Spinner(statusText(initial ?? {failed: 0, succeeded: 0})).start()

  return {
    onConcurrencyLimit({active, limit}) {
      spinner.update(`Waiting for a free slot: ${active} of ${limit} runs active...`)
    },
    onFailure(failure) {
      const reason = failure.status === undefined ? failure.message : `HTTP ${failure.status}: ${failure.message}`
      spinner.persist(`✗ ${failure.ref}: ${reason}`)
    },
    onHourlyLimit(waitMs) {
      const resumesAt = new Date(Date.now() + waitMs).toLocaleTimeString()
      spinner.countdown(
        waitMs,
        (secondsLeft) =>
          `Hourly limit for this webhook reached, resuming at ${resumesAt} (in ${formatDuration(secondsLeft * 1000)})...`,
      )
    },
    onProgress(summary) {
      spinner.update(statusText(summary))
    },
    onRateLimited(waitMs) {
      spinner.countdown(waitMs, (secondsLeft) => `Rate limited by the webhook, resuming in ${secondsLeft}s...`)
    },
    onWaitingForRuns({active}) {
      spinner.update(`Waiting for ${active} flow run(s) to finish...`)
    },
    stop() {
      spinner.stop()
    },
  }
}
