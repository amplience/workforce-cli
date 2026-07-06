import {input} from '@inquirer/prompts'
import {Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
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
      required: false,
    }),
    file: Flags.string({
      char: 'F',
      description: 'Path to an exported flow JSON file containing the label, description and flow',
      exclusive: ['description', 'flow', 'label'],
      required: false,
    }),
    flow: Flags.string({
      char: 'f',
      description: 'The flow definition as an escaped JSON string',
      exclusive: ['file'],
      required: false,
    }),
    label: Flags.string({
      char: 'l',
      description: 'The label of the content flow',
      exclusive: ['file'],
      required: false,
    }),
  }

  async run(): Promise<CreatedFlow> {
    const {flags} = await this.parse(FlowsCreate)

    let description: string
    let flow: string
    let label: string

    if (flags.file === undefined) {
      // Properties supplied as individual flags. `--flow` is an escaped JSON
      // string, so decode it before sending. Prompt interactively for any
      // value that was not provided.
      label = flags.label ?? (await input({message: 'Label'}))
      description = flags.description ?? (await input({message: 'Description'}))
      const rawFlow = flags.flow ?? (await input({message: 'Flow (escaped JSON)'}))

      let decodedFlow: unknown
      try {
        decodedFlow = JSON.parse(rawFlow)
      } catch {
        return this.error('The --flow value is not valid escaped JSON')
      }

      if (typeof decodedFlow !== 'string') {
        return this.error('The --flow value must be an escaped JSON string')
      }

      flow = decodedFlow
    } else {
      // A single exported flow file provides every property. Its `flow`
      // property already holds the escaped JSON string, so it is sent to the
      // API as-is (only the wrapper object is parsed here).
      let fileContents: string
      try {
        fileContents = await readFile(flags.file, 'utf8')
      } catch {
        return this.error(`Could not read flow file at "${flags.file}"`)
      }

      let parsedFile: unknown
      try {
        parsedFile = JSON.parse(fileContents)
      } catch {
        return this.error(`Flow file at "${flags.file}" is not valid JSON`)
      }

      const fileData = parsedFile as {description?: unknown; flow?: unknown; label?: unknown}

      if (
        typeof fileData?.label !== 'string' ||
        typeof fileData?.description !== 'string' ||
        typeof fileData?.flow !== 'string'
      ) {
        return this.error(
          `Flow file at "${flags.file}" must contain "label", "description" and "flow" string properties`,
        )
      }

      label = fileData.label
      description = fileData.description
      flow = fileData.flow
    }

    const created = await createContentFlow(this.profile.token, {
      cmsHubId: this.profile.hubId,
      description,
      flow,
      label,
    })

    this.log(renderCreatedFlow(created))

    return created
  }
}
