import {Flags} from '@oclif/core'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {createContentFlow, CreatedFlow} from '../flows.service.js'
import {renderCreatedFlow} from './create.presenter.js'

export default class FlowsCreate extends BaseCommandWithProfile<typeof FlowsCreate> {
  static description = 'Create a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --file ./exported-flow.json`,
    `<%= config.bin %> <%= command.id %> --label "The Label" --description "The description" --flow "<escaped flow JSON string>"`,
  ]
  static flags = {
    description: Flags.string({
      char: 'd',
      description: 'The description of the content flow',
      exclusive: ['file'],
    }),
    file: Flags.string({
      char: 'F',
      description: 'Path to an exported flow JSON file containing the label, description and flow',
      exclusive: ['description', 'flow', 'label'],
    }),
    flow: Flags.string({
      char: 'f',
      description: 'The flow definition as an escaped JSON string, or a path to a file containing it',
      exclusive: ['file'],
    }),
    force: Flags.boolean({
      description: 'Skip the confirmation prompt',
    }),
    label: Flags.string({
      char: 'l',
      description: 'The label of the content flow',
      exclusive: ['file'],
    }),
  }

  async run(): Promise<CreatedFlow> {
    const {flags} = this

    let description: string
    let flow: string
    let label: string

    if (flags.file === undefined) {
      // Properties supplied as individual flags. Prompt interactively for any
      // value that was not provided, or error when --force is used. `--flow`
      // is an escaped JSON string; `resolveFlagFile` reads it from a file when
      // the value is a path to one, otherwise it uses the value as-is. Either
      // way it is decoded before sending.
      const flowResult = await this.resolveFlagFile('flow', {
        prompt: () => input({message: 'Flow (escaped JSON or file path)'}),
        required: true,
      })
      const labelResult = await this.resolveFlagValue('label', {
        prompt: () => input({message: 'Label'}),
        required: true,
      })
      const descriptionResult = await this.resolveFlagValue('description', {
        prompt: () => input({message: 'Description'}),
        required: true,
      })

      label = labelResult.value
      description = descriptionResult.value

      let decodedFlow: unknown
      try {
        decodedFlow = JSON.parse(flowResult.value)
      } catch {
        return this.error('The --flow value is not valid escaped JSON')
      }

      if (typeof decodedFlow !== 'string') {
        return this.error('The --flow value must be an escaped JSON string')
      }

      flow = decodedFlow
    } else {
      // The `--file` flag may point at an exported flow file or contain the raw
      // JSON directly. `resolveFlagFile` reads the file when the value is a
      // path to one, otherwise it uses the value as-is.
      const {source, value} = await this.resolveFlagFile('file', {required: true})

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(value ?? '')
      } catch {
        return this.error(`Flow data from ${source} is not valid JSON`)
      }

      const fileData = parsedFile as {description?: unknown; flow?: unknown; label?: unknown}

      if (
        typeof fileData?.label !== 'string' ||
        typeof fileData?.description !== 'string' ||
        typeof fileData?.flow !== 'string'
      ) {
        return this.error(`Flow data from ${source} must contain "label", "description" and "flow" string properties`)
      }

      label = fileData.label
      description = fileData.description
      flow = fileData.flow
    }

    const confirmed = await this.confirm(`Are you sure you want to create flow "${label}"?`)

    if (!confirmed) {
      return this.error('Aborted', {exit: 1})
    }

    const created = await this.withProgress('Creating flow...', () =>
      createContentFlow(this.profile.token, {
        cmsHubId: this.profile.hubId,
        description,
        flow,
        label,
      }),
    )

    this.log(renderCreatedFlow(created))

    return created
  }
}
