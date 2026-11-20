import {Flags} from '@oclif/core'
import path from 'node:path'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {ImportReporter} from '../../../../lib/import/reporter.js'
import {confirm, input, select} from '../../../../lib/prompts.js'
import {UserInputError} from '../../../../lib/user-input-error.js'
import {fetchFlowRunEvents} from '../../../runs/events/events.service.js'
import {createOutputCollector, createRunOutputs, OUTPUT_EVENT_WINDOW} from './webhooks.output.service.js'
import {checkLines, createTriggerReporter, renderSummary, summaryLogLines} from './webhooks.presenter.js'
import {resolveWebhookTarget, triggerPayloads, type WebhookTarget} from './webhooks.service.js'
import {createRun, type CreateRunOptions, defaultStateDir, findRun, type RunStore} from './webhooks.state.service.js'
import {createHubRunTracker} from './webhooks.tracker.service.js'

export default class FlowsTriggerWebhooks extends BaseCommandWithProfile<typeof FlowsTriggerWebhooks> {
  static description =
    'Send each record of a .jsonl file, or each .json file in a folder, to a saved webhook that starts a flow run. A unique "amp:flow-cli:id" is added to every payload and used to find the flow run each webhook starts. Requests are sent one at a time, kept within the saved hourly limit for the webhook, and back off when the webhook responds with 429. No more webhooks are sent while the maximum number of runs started by this command are still active. Not suitable for flows with human reviews. A record of the progress of each payload is kept in the state directory, so a run that is interrupted can be resumed by running the same command again. Pass --collect-output to also write the output of completed runs, with the correlation id and the line or file each came from, to the run directory by default, or to --collect-output-dir if specified. Outputs match the input shape: output.jsonl for a .jsonl file, an output folder with a file per payload file for a folder of .json files. Your own files are never changed or moved. See docs/user-guides/trigger-flows-in-bulk.md for details.'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --max-concurrency 3 --match-timeout 5`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --resume`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --restart`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --log-file ./trigger.log`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --dry-run`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl --collect-output "Product description"`,
  ]
  static flags = {
    'collect-output': Flags.string({
      description:
        'Collect the output of completed runs: the last of the final 5 events of a run whose input is named this (inMessages.in.name, the name set on the flow action) is collected, if its output is JSON. The output is written to the run directory, or --collect-output-dir if specified, in the shape of the input: a .jsonl file gives output.jsonl, a folder of .json files gives an output folder with a file of the same name for each. Can be passed more than once.',
      multiple: true,
    }),
    'collect-output-dir': Flags.string({
      description: 'Directory to write collected output to, instead of the run directory inside --state-dir.',
    }),
    'dry-run': Flags.boolean({
      description:
        'Do everything except send the webhooks: check the webhook and payloads and show what would be sent. Run state is not changed.',
    }),
    'log-file': Flags.string({
      description: 'Append the action log to this file, in addition to writing it to stderr',
    }),
    'match-timeout': Flags.integer({
      default: 10,
      description: 'Minutes to wait for a sent webhook to start a run before counting the payload as failed',
      min: 1,
    }),
    'max-concurrency': Flags.integer({
      default: 10,
      description: 'Maximum number of runs started by this command that may be active at once',
      min: 1,
    }),
    name: Flags.string({
      description: 'Name of a saved webhook (see "profiles webhooks add") or its id',
    }),
    payloads: Flags.string({
      description: 'Path to a .jsonl file, or a folder of .json files, whose contents are sent as webhook payloads',
    }),
    restart: Flags.boolean({
      description:
        'Do not resume a previous run of these payloads: archive it and send everything again from the start',
      exclusive: ['resume'],
    }),
    resume: Flags.boolean({
      description: 'Resume a previous run of these payloads without asking, sending only what is left',
      exclusive: ['restart'],
    }),
    'state-dir': Flags.string({
      description:
        'Directory to keep run state in, instead of the default ~/.amplience/workforce. Holds the in-progress, completed and failed payloads and a state file for each one.',
    }),
  }

  async run(): Promise<void> {
    const {value: webhookName} = await this.resolveFlagValue('name', {
      prompt: () => this.promptForWebhook(),
      required: true,
    })
    const {value: inputPath} = await this.resolveFlagValue('payloads', {
      prompt: () => input({message: 'Path to a .jsonl file or a folder of .json files'}),
      required: true,
    })

    const {run, target} = await this.prepare(webhookName, inputPath)
    const {source} = run

    if (source.total === 0) {
      this.error(`No payloads found in "${inputPath}"`)
    }

    const dryRun = this.flags['dry-run']
    const log = ImportReporter.open({
      header: `trigger ${source.total} payload(s) to webhook "${target.name}" from ${path.resolve(inputPath)}`,
      logFile: this.flags['log-file'],
      mode: dryRun ? 'dry-run' : 'live',
      stderr: (message) => this.logToStderr(message),
    })

    run.setLogger((message) => log.toLog([message]))

    for (const line of checkLines(target, source.total)) {
      log.toTerminalAndLog(line)
    }

    const reporter = createTriggerReporter({
      dryRun,
      initial: {
        failed: run.counts().failed,
        succeeded: run.counts().completed + run.counts().inProgress,
      },
      log,
      total: source.total,
    })
    const concurrency = {
      limit: this.flags['max-concurrency'],
      matchTimeoutMs: this.flags['match-timeout'] * 60_000,
      tracker: createHubRunTracker(this.profile.token, this.profile.hubId),
      waitForRuns: true,
    }
    const collectNames = [...new Set((this.flags['collect-output'] ?? []).map((name) => name.trim()).filter(Boolean))]
    const collecting = collectNames.length > 0
    // A dry run sends nothing, so there are no runs to collect from and no files to write.
    const outputs =
      collecting && !dryRun
        ? createRunOutputs({
            collector: await createOutputCollector({
              kind: run.kind,
              outputDir: path.resolve(this.flags['collect-output-dir'] ?? run.dir),
            }),
            fetchEvents: (runIds) => fetchFlowRunEvents(this.profile.token, runIds, {last: OUTPUT_EVENT_WINDOW}),
            names: collectNames,
          })
        : undefined

    if (collecting) {
      log.toTerminalAndLog(
        `${dryRun ? 'Would collect' : 'Collecting'} output named ${collectNames.map((name) => `"${name}"`).join(', ')}`,
      )
    }

    const session = await run.startSession({
      ...(collecting && {collectOutput: {names: collectNames}}),
      matchTimeoutMinutes: this.flags['match-timeout'],
      maxConcurrency: this.flags['max-concurrency'],
    })
    let summary
    try {
      summary = await triggerPayloads(target, source, {...reporter, concurrency, dryRun, outputs, state: run})
      // Not in the finally block, so an interrupted or failed session stays unfinished in the manifest.
      await run.finishSession(summary)
      log.toLog(summaryLogLines({dryRun, ...run.sessionCounts(), collecting, summary}))
    } finally {
      reporter.stop()
      await log.close()
    }

    this.log(
      renderSummary({
        collecting,
        dryRun,
        ...run.sessionCounts(),
        logFile: this.flags['log-file'],
        session,
        stateDir: run.dir,
        summary,
      }),
    )

    if (outputs !== undefined) {
      this.log(`Output: ${outputs.path}`)
    }

    if (summary.failed > 0) {
      this.error(`${summary.failed} of ${source.total} payloads failed`)
    }
  }

  private async prepare(webhookName: string, inputPath: string): Promise<{run: RunStore; target: WebhookTarget}> {
    try {
      const target = await this.withProgress('Checking webhook...', () =>
        resolveWebhookTarget(this.profile, webhookName),
      )
      const run = await this.startRun({
        cliVersion: this.config.version,
        inputPath: path.resolve(inputPath),
        profile: this.profile.name,
        stateDir: this.flags['state-dir'] ?? defaultStateDir(),
        webhook: target.name,
        webhookId: target.id,
      })
      return {run, target}
    } catch (error) {
      if (error instanceof UserInputError) {
        return this.error(error.message)
      }

      throw error
    }
  }

  private async promptForWebhook(): Promise<string> {
    const names = Object.keys(this.profile.webhooks ?? {})

    if (names.length === 0) {
      return this.error(
        `No webhooks saved in profile "${this.profile.name}". Add one with "workforce profiles webhooks add".`,
      )
    }

    return select({choices: names.map((name) => ({name, value: name})), message: 'Select a webhook'})
  }

  private async shouldResume(previous: RunStore): Promise<boolean> {
    this.requireInteractive(
      'A previous run of these payloads was found; re-run with --resume to resume it or --restart to start again',
    )

    const {completed, failed, inProgress, pending} = previous.counts()
    return confirm({
      default: true,
      message: `A previous run of these payloads was found (${completed} completed, ${failed} failed, ${inProgress} in progress, ${pending} not sent). Continue where you left off?`,
    })
  }

  /** Resumes the previous run of this input when there is one and the user wants that, otherwise starts a new one. */
  private async startRun(options: CreateRunOptions): Promise<RunStore> {
    // A dry run asks and decides exactly as a real run does, but keeps every change in memory.
    const readOnly = this.flags['dry-run']
    const previous = await findRun(options, {readOnly})

    if (previous !== undefined && !this.flags.restart && (this.flags.resume || (await this.shouldResume(previous)))) {
      return previous
    }

    return createRun(options, {readOnly})
  }
}
