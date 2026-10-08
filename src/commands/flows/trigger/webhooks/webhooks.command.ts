import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../../base-commands/base-command-with-profile.js'
import {openPayloadSource} from '../../../../lib/payload-source.js'
import {input, select} from '../../../../lib/prompts.js'
import {UserInputError} from '../../../../lib/user-input-error.js'
import {createTriggerReporter, renderSummary} from './webhooks.presenter.js'
import {resolveWebhookTarget, triggerPayloads} from './webhooks.service.js'

export default class FlowsTriggerWebhooks extends BaseCommandWithProfile<typeof FlowsTriggerWebhooks> {
  static description =
    'Send each record of a .jsonl file, or each .json file in a folder, to a saved webhook that starts a flow run. A unique "amp:flow-cli:id" is added to every payload. Requests are sent one at a time, kept within the saved hourly limit for the webhook, and back off when the webhook responds with 429. Not suitable for flows with human reviews.'
  static examples = [
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads.jsonl`,
    `<%= config.bin %> <%= command.id %> --name orders --payloads ./payloads`,
  ]
  static flags = {
    name: Flags.string({
      char: 'n',
      description: 'Name of a saved webhook (see "profiles webhooks add") or its id',
    }),
    payloads: Flags.string({
      char: 'p',
      description: 'Path to a .jsonl file, or a folder of .json files, whose contents are sent as webhook payloads',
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

    const {source, target} = await this.prepare(webhookName, inputPath)

    if (source.total === 0) {
      this.error(`No payloads found in "${inputPath}"`)
    }

    const reporter = createTriggerReporter(source.total)
    let summary
    try {
      summary = await triggerPayloads(target, source, reporter)
    } finally {
      reporter.stop()
    }

    this.log(renderSummary(summary))

    if (summary.failed > 0) {
      this.error(`${summary.failed} of ${source.total} payloads failed`)
    }
  }

  private async prepare(webhookName: string, inputPath: string) {
    try {
      const target = await this.withProgress('Checking webhook...', () =>
        resolveWebhookTarget(this.profile, webhookName),
      )
      const source = await openPayloadSource(inputPath)
      return {source, target}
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
}
