import type {ImportReporter} from '../../../../lib/import/reporter.js'
import type {TriggerFailure, TriggerSummary, WebhookTarget} from './webhooks.service.js'
import type {SessionCounts} from './webhooks.state.service.js'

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

export type RunReport = {
  /** Output was collected, or in a dry run would have been. */
  collecting?: boolean
  /** Nothing was sent, so nothing can have started or finished. */
  dryRun?: boolean
  /** Items started by earlier sessions, by how they stand now, including ones that settled during this session. */
  earlier: SessionCounts
  /** The log file, when one was requested. */
  logFile?: string
  /** The session number, when this command had work to do. */
  session?: number
  /** Where the run's state is kept; shown for a real run only, as a dry run keeps its state in memory. */
  stateDir?: string
  summary: TriggerSummary
  /** Items started by this session. */
  thisRun: SessionCounts
}

/** What this command started, then separately what earlier commands started. */
export function renderSummary({
  collecting,
  dryRun,
  earlier,
  logFile,
  session,
  stateDir,
  summary,
  thisRun,
}: RunReport): string {
  const unlessDryRun = (row: [string, string]): Array<[string, string]> => (dryRun ? [] : [row])
  const rows: Array<[string, string]> = [
    [dryRun ? 'Would trigger' : 'Triggered', String(summary.sent)],
    ...unlessDryRun(['Completed', String(thisRun.completed)]),
    ['Failed', String(thisRun.failed)],
    ...unlessDryRun(['Still running', String(thisRun.inProgress)]),
    ...(collecting && !dryRun
      ? ([
          ['Outputs collected', String(summary.outputsCollected)],
          ['Runs without output', String(summary.outputsMissing)],
        ] as Array<[string, string]>)
      : []),
    ['Retried', String(summary.retried)],
    ['Time paused', formatDuration(summary.pausedMs)],
    ['Elapsed', formatDuration(summary.elapsedMs)],
    ...(stateDir === undefined || dryRun ? [] : ([['State folder', stateDir]] as Array<[string, string]>)),
    ...(logFile === undefined ? [] : ([['Log file', logFile]] as Array<[string, string]>)),
  ]

  if (session !== undefined && session > 1) {
    rows.unshift(['Session', String(session)])
  }

  const tables = [renderKeyValueTable(dryRun ? 'This run (dry run)' : 'This run', rows)]

  if (earlier.completed + earlier.failed + earlier.inProgress > 0) {
    tables.push(
      renderKeyValueTable('Earlier runs', [
        ['Completed', String(earlier.completed)],
        ['Failed', String(earlier.failed)],
        ['Still running', String(earlier.inProgress)],
      ]),
    )
  }

  return tables.join('\n')
}

/** One line per fact, for the end of the log file. */
export function summaryLogLines({
  collecting,
  dryRun,
  summary,
  thisRun,
}: Pick<RunReport, 'collecting' | 'dryRun' | 'summary' | 'thisRun'>): string[] {
  if (dryRun) {
    return [`Would trigger ${summary.sent}, failed ${thisRun.failed}`]
  }

  return [
    `Triggered ${summary.sent}, completed ${thisRun.completed}, failed ${thisRun.failed}, still running ${thisRun.inProgress}`,
    ...(collecting ? [`Outputs collected ${summary.outputsCollected}, runs without output ${summary.outputsMissing}`] : []),
    `Retried ${summary.retried}, rate limited (429) ${summary.rateLimited}, paused ${formatDuration(summary.pausedMs)}, elapsed ${formatDuration(summary.elapsedMs)}`,
  ]
}

/** What was checked before anything is sent, so a dry run and a real run open with the same facts. */
export function checkLines(target: Pick<WebhookTarget, 'id' | 'name' | 'secret' | 'security'>, total: number): string[] {
  const {security} = target
  const signing =
    security.type === 'hmac'
      ? `HMAC ${security.algorithm} in "${security.header}", secret ${target.secret === undefined ? 'missing' : 'available'}`
      : 'not required'

  return [`Webhook "${target.name}" (${target.id}) exists on this hub and has a URL`, `Signing: ${signing}`, `Found ${total} payload(s)`]
}

export type TriggerReporter = {
  onFailure: (failure: TriggerFailure) => void
  onHourlyLimit: (waitMs: number) => void
  onMatched: (ref: string, runId: string, status: string) => void
  onOutputError: (message: string) => void
  onPollScheduled: (delayMs?: number) => void
  onProgress: (summary: TriggerSummary) => void
  onRateLimited: (waitMs: number) => void
  onRunStatus: (update: {finished: boolean; runId: string; status: string}) => void
  onSent: (ref: string) => void
  stop: () => void
}

export type TriggerReporterOptions = {
  dryRun: boolean
  /** The counts of an earlier session of the run, which progress carries on from. */
  initial?: Pick<TriggerSummary, 'failed' | 'succeeded'>
  /** Where failures and notable events are also written; it also adds the dry run prefix to what it writes. */
  log: ImportReporter
  /** The most runs the live list shows, which is the number that can be active at once. */
  maxRows: number
  total: number
}

/**
 * Progress and failures go to stderr via the spinner so stdout stays clean for the summary. Everything that
 * happens to a payload, and every pause, is also written to the log file when there is one. The log never
 * includes payloads, headers or secrets.
 */
export function createTriggerReporter({dryRun, initial, log, maxRows, total}: TriggerReporterOptions): TriggerReporter {
  const statusText = (summary: Pick<TriggerSummary, 'failed' | 'succeeded'>): string =>
    `${dryRun ? 'Previewing webhook trigger' : 'Triggering webhooks'}: ${summary.succeeded + summary.failed}/${total} (${summary.succeeded} ${dryRun ? 'would be sent' : 'succeeded'}, ${summary.failed} failed)`

  const spinner = new Spinner(statusText(initial ?? {failed: 0, succeeded: 0})).start()
  log.attachSpinner(spinner)

  // Only runs matched by this command are listed, so a status update for any other run is ignored.
  const activeRuns = new Set<string>()
  let nextPollAt: number | undefined
  let pollingRuns = false

  const pollRow = (frame: string): string[] => {
    if (!pollingRuns) {
      return []
    }

    const secondsLeft = Math.ceil(((nextPollAt ?? 0) - Date.now()) / 1000)
    return [`${frame} ${secondsLeft > 0 ? `Checking for runs in ${secondsLeft}s` : 'Checking for runs...'}`]
  }

  spinner.setDetails((frame) => [
    ...pollRow(frame),
    ...[...activeRuns].slice(0, maxRows).map((runId) => `Run ${runId} in progress`),
  ])

  return {
    onFailure(failure) {
      const reason = failure.status === undefined ? failure.message : `HTTP ${failure.status}: ${failure.message}`
      log.outcome({failed: true, lines: [log.format(`✗ ${failure.ref}: ${reason}`)], spinner})
    },
    onHourlyLimit(waitMs) {
      const resumesAt = new Date(Date.now() + waitMs).toLocaleTimeString()
      log.toLog([`Hourly limit for this webhook reached, resuming at ${resumesAt} (in ${formatDuration(waitMs)})`])
      spinner.countdown(
        waitMs,
        (secondsLeft) =>
          `Hourly limit for this webhook reached, resuming at ${resumesAt} (in ${formatDuration(secondsLeft * 1000)})...`,
      )
    },
    onMatched(ref, runId) {
      log.toLog([`Matched ${ref} to run ${runId}`])
      activeRuns.add(runId)
    },
    onOutputError(message) {
      log.outcome({failed: false, lines: [log.format(`Could not read the output of some completed runs: ${message}`)], spinner})
    },
    onPollScheduled(delayMs) {
      pollingRuns = delayMs !== undefined
      nextPollAt = delayMs === undefined ? undefined : Date.now() + delayMs
    },
    onProgress(summary) {
      spinner.update(statusText(summary))
    },
    onRateLimited(waitMs) {
      log.toLog([`Rate limited by the webhook (HTTP 429), waiting ${formatDuration(waitMs)} before trying again`])
      spinner.countdown(waitMs, (secondsLeft) => `Rate limited by the webhook, resuming in ${secondsLeft}s...`)
    },
    onRunStatus({finished, runId}) {
      if (finished) {
        activeRuns.delete(runId)
      }
    },
    onSent(ref) {
      log.toLog([dryRun ? `Would trigger ${ref}` : `Triggered ${ref}`])
    },
    stop() {
      activeRuns.clear()
      pollingRuns = false
      spinner.setDetails([])
      log.attachSpinner()
      spinner.stop()
    },
  }
}
