import {input} from '@inquirer/prompts'
import {Command, Flags} from '@oclif/core'
import {readFile} from 'node:fs/promises'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {renderCreatedFlow} from './create.presenter.js'
import {createContentFlow, CreatedFlow} from './create.service.js'

export default class FlowsCreate extends Command {
  static description = 'Create a content flow for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --label <label> --description <description> --flow <flow-file>`,
  ]
  static flags = {
    description: Flags.string({char: 'd', description: 'The description of the content flow', required: false}),
    flow: Flags.string({char: 'f', description: 'Path to a JSON file containing the flow definition', required: false}),
    label: Flags.string({char: 'l', description: 'The label of the content flow', required: false}),
  }

  async run(): Promise<CreatedFlow> {
    const {flags} = await this.parse(FlowsCreate)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    if (profile.hubId === undefined) {
      this.error(`Profile "${profileName}" does not have a hub assigned. Set one with "workforce profiles set-hub".`)
    }

    const cmsHubId = profile.hubId

    let {description, label} = flags
    let flowPath = flags.flow

    // Each field is required by the API. Prompt interactively for any value
    // that was not supplied as a flag.
    if (label === undefined) {
      label = await input({message: 'Label'})
    }

    if (description === undefined) {
      description = await input({message: 'Description'})
    }

    if (flowPath === undefined) {
      flowPath = await input({message: 'Flow file path'})
    }

    let flowFileContents: string
    try {
      flowFileContents = await readFile(flowPath, 'utf8')
    } catch {
      return this.error(`Could not read flow file at "${flowPath}"`)
    }

    let parsedFlowFile: unknown
    try {
      parsedFlowFile = JSON.parse(flowFileContents)
    } catch {
      return this.error(`Flow file at "${flowPath}" is not valid JSON`)
    }

    // The flow file wraps the flow definition in a `flow` property whose value
    // is itself a JSON string. The API's `$flow` argument expects that inner
    // string, so extract it rather than sending the whole file.
    const flow = (parsedFlowFile as {flow?: unknown})?.flow
    if (typeof flow !== 'string') {
      return this.error(`Flow file at "${flowPath}" must contain a "flow" string property`)
    }

    const created = await createContentFlow(profile.token, {cmsHubId, description, flow, label})

    this.log(renderCreatedFlow(created))

    return created
  }
}
