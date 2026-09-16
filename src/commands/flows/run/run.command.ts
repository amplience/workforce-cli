import {Flags} from '@oclif/core'
import {writeFile} from 'node:fs/promises'

import type {ContentFlowRunStatus, FlowRunEvent} from '../../../types/flows.js'
import type {RunResult, RunRow} from './run.service.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {mapWithConcurrency} from '../../../lib/concurrency.js'
import {resolveTextOrFile} from '../../../lib/text-or-file.js'
import {fetchContentFlowRun} from '../runs/get/get.service.js'
import {CONTENT_FLOW_RUN_TERMINAL_STATUSES, fetchContentFlowRunEvents} from '../runs/runs.service.js'
import {renderRunResult, renderRunSummary} from './run.presenter.js'
import {parseRunRowsCsv, resolveTriggerActionId, runContentFlow, writeRunResultsCsv} from './run.service.js'

const DEFAULT_CONCURRENCY = 5

/** How often to re-check an in-progress run's status while waiting for it to finish. */
const POLL_INTERVAL_MS = 3000

type SingleRunResult = {
  flowId: string
  runId: string
  status?: ContentFlowRunStatus
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/** The most recently started action, if any, for narrating progress while a run is in flight. */
function latestActionLabel(events: FlowRunEvent[]): string | undefined {
  return [...events].reverse().find((event) => event.action !== undefined)?.action
}

export default class FlowsRun extends BaseCommandWithProfile<typeof FlowsRun> {
  static description =
    'Trigger a content flow run, or bulk-trigger many from a CSV, on the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --flow-id <flow-id> --input '{"foo":"bar"}'`,
    `<%= config.bin %> <%= command.id %> --flow-id <flow-id> --input ./payload.json`,
    `<%= config.bin %> <%= command.id %> --source ./runs.csv --output ./results.csv`,
    `<%= config.bin %> <%= command.id %> --source ./runs.csv --output ./results.csv --concurrency 10`,
  ]
  static flags = {
    concurrency: Flags.integer({
      default: DEFAULT_CONCURRENCY,
      description: 'Number of flow runs to trigger concurrently when using --source',
    }),
    'flow-id': Flags.string({
      description: 'The id of a single content flow to run',
      exclusive: ['source'],
    }),
    force: Flags.boolean({description: 'Skip the confirmation prompt'}),
    input: Flags.string({
      description: 'The input for the flow run: literal text/JSON, a file path, or "-" for stdin',
      exclusive: ['source'],
    }),
    label: Flags.string({
      default: '',
      description: 'A label for the run',
      exclusive: ['source'],
    }),
    output: Flags.string({
      description: 'Path to write the results CSV to (required when using --source)',
    }),
    source: Flags.string({
      description: 'Path to a CSV file (or the raw contents) listing the flow ids and inputs to run in bulk',
      exclusive: ['flow-id', 'input', 'label'],
    }),
    wait: Flags.boolean({
      allowNo: true,
      description:
        'Wait for the run to finish and report its progress. Defaults to on when running interactively, off otherwise',
    }),
  }
  /** Caches each flow's trigger action id, since bulk rows often repeat the same flow id. */
  private readonly actionIdCache = new Map<string, Promise<string>>()

  async run(): Promise<RunResult[] | SingleRunResult> {
    const {flags} = this

    if (flags['flow-id'] === undefined && flags.source === undefined) {
      this.error('Provide either --flow-id or --source')
    }

    if (flags.concurrency < 1) {
      this.error('The --concurrency flag must be at least 1')
    }

    return flags.source === undefined ? this.runSingle() : this.runBulk()
  }

  /** Run every row of a `--source` CSV, up to `--concurrency` at a time, continuing past row failures. */
  private async processRow(token: string, row: RunRow): Promise<RunResult> {
    const base = {flowId: row.flowId, input: row.input, label: row.label, row: row.row}

    if (row.flowId === '') {
      return {...base, error: 'Missing Flow ID', status: 'failed'}
    }

    if (row.label === '') {
      return {...base, error: 'Missing Label', status: 'failed'}
    }

    if (row.input === '') {
      return {...base, error: 'Missing Input', status: 'failed'}
    }

    let payload: string
    try {
      ;({value: payload} = await resolveTextOrFile(row.input))
    } catch (error) {
      return {...base, error: error instanceof Error ? error.message : String(error), status: 'failed'}
    }

    try {
      const actionId = await this.resolveActionId(token, row.flowId)
      const runId = await runContentFlow(token, {
        attributes: [],
        flowId: row.flowId,
        label: row.label,
        tags: [],
        trigger: {actionId, payload, portName: 'trigger'},
      })
      return {...base, runId, status: 'success'}
    } catch (error) {
      return {...base, error: error instanceof Error ? error.message : String(error), status: 'failed'}
    }
  }

  /** Look up (and cache) a flow's trigger action id, so a flow id repeated across rows is only fetched once. */
  private resolveActionId(token: string, flowId: string): Promise<string> {
    let cached = this.actionIdCache.get(flowId)

    if (cached === undefined) {
      cached = resolveTriggerActionId(token, flowId)
      // Don't cache a failure — a transient error shouldn't permanently doom every row for this flow.
      cached.catch(() => this.actionIdCache.delete(flowId))
      this.actionIdCache.set(flowId, cached)
    }

    return cached
  }

  private async runBulk(): Promise<RunResult[]> {
    const {flags} = this

    if (flags.output === undefined) {
      this.error('The --output flag is required when using --source')
    }

    const {source: sourceLabel, value: csvContents} = await this.resolveFlagFile('source', {required: true})

    let rows: RunRow[]
    try {
      rows = parseRunRowsCsv(csvContents)
    } catch (error) {
      return this.error(error instanceof Error ? error.message : String(error))
    }

    if (rows.length === 0) {
      this.error('The CSV contains no rows to run')
    }

    const confirmed = await this.confirm(
      `You are about to trigger ${rows.length} flow run(s) from ${sourceLabel}. Are you sure?`,
    )
    if (!confirmed) {
      return this.abort()
    }

    const {token} = this.profile
    const {concurrency, output} = flags
    let processed = 0
    let failedCount = 0

    const results = await this.withProgress('Running flows...', (update) => {
      update(`[0/${rows.length}] processed`)

      return mapWithConcurrency(rows, concurrency, async (row) => {
        const result = await this.processRow(token, row)
        processed += 1
        if (result.status === 'failed') failedCount += 1
        update(`[${processed}/${rows.length}] processed${failedCount > 0 ? ` (${failedCount} failed)` : ''}`)
        return result
      })
    })

    await writeFile(output as string, writeRunResultsCsv(results), 'utf8')

    this.log(renderRunSummary(results, output as string))

    return results
  }

  private async runSingle(): Promise<SingleRunResult> {
    const flowId = this.flags['flow-id'] as string
    const {label} = this.flags
    const {value: input} = await this.resolveFlagFile('input', {required: true})

    const confirmed = await this.confirm(`Are you sure you want to run flow "${flowId}"?`)
    if (!confirmed) {
      return this.abort()
    }

    const {token} = this.profile
    const runId = await this.withProgress('Triggering flow...', async () => {
      const actionId = await this.resolveActionId(token, flowId)
      return runContentFlow(token, {
        attributes: [],
        flowId,
        label,
        tags: [],
        trigger: {actionId, payload: input, portName: 'trigger'},
      })
    })

    const shouldWait = this.flags.wait ?? Boolean(process.stderr.isTTY)

    if (!shouldWait) {
      this.log(renderRunResult(flowId, runId))
      return {flowId, runId}
    }

    const status = await this.waitForCompletion(runId)

    this.log(renderRunResult(flowId, runId, status))

    if (status !== 'COMPLETE') {
      this.error(`Flow run "${runId}" ended with status ${status}`)
    }

    return {flowId, runId, status}
  }

  /** Poll a run's status (and latest action, for narration) until it reaches a terminal state. */
  private async waitForCompletion(runId: string): Promise<ContentFlowRunStatus> {
    const {token} = this.profile

    return this.withProgress('Running flow...', async (update) => {
      for (;;) {
        // eslint-disable-next-line no-await-in-loop -- intentional poll delay between status checks
        const run = await fetchContentFlowRun(token, runId)
        if (run === undefined) {
          this.error(`Run "${runId}" could not be found`)
        }

        // eslint-disable-next-line no-await-in-loop -- intentional poll delay between status checks
        const events = await fetchContentFlowRunEvents(token, runId)
        const action = latestActionLabel(events)
        update(`Status: ${run.status}${action ? ` — running "${action}"` : ''}`)

        const status = run.status as ContentFlowRunStatus
        if (CONTENT_FLOW_RUN_TERMINAL_STATUSES.has(status)) {
          return status
        }

        // eslint-disable-next-line no-await-in-loop -- intentional poll delay between status checks
        await sleep(POLL_INTERVAL_MS)
      }
    })
  }
}
