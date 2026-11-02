import {Flags} from '@oclif/core'

import type {Flow} from '../../../types/flows.js'

import {BaseCommandWithProfile} from '../../../base-commands/base-command-with-profile.js'
import {input} from '../../../lib/prompts.js'
import {renderCreatedFlow} from '../create/create.presenter.js'
import {createContentFlow, CreatedFlow, fetchContentFlow} from '../flows.service.js'

export default class FlowsDuplicate extends BaseCommandWithProfile<typeof FlowsDuplicate> {
  static description = 'Duplicate a content flow within the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY=`,
    `<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3c6MzBjOTIxMGY= --label "The Label" --description "The description" --force`,
  ]
  static flags = {
    description: Flags.string({
      description: 'The description of the new content flow (defaults to the original description)',
    }),
    force: Flags.boolean({
      description: 'Skip the confirmation prompt',
    }),
    id: Flags.string({description: 'The id of the content flow to duplicate'}),
    label: Flags.string({description: 'The label of the new content flow'}),
  }

  async run(): Promise<CreatedFlow> {
    const {value: id} = await this.resolveFlagValue('id', {
      prompt: () => input({message: 'Flow ID'}),
      required: true,
    })

    const source = await this.withProgress('Fetching flow...', () => fetchContentFlow(this.profile.token, id))

    if (source === undefined) {
      return this.error(`No flow found with id "${id}". Run "workforce flows list" to see available flow IDs.`)
    }

    const {value: label} = await this.resolveFlagValue('label', {
      prompt: () => input({default: `Copy of ${source.label}`, message: 'Label'}),
      required: true,
    })
    const description = await this.resolveDescription(source)

    const confirmed = await this.confirm(`Are you sure you want to duplicate flow "${source.label}" as "${label}"?`)

    if (!confirmed) {
      return this.abort()
    }

    const created = await this.withProgress('Duplicating flow...', () =>
      createContentFlow(this.profile.token, {
        cmsHubId: this.profile.hubId,
        description,
        flow: source.flow,
        label,
      }),
    )

    this.log(renderCreatedFlow(created))

    return created
  }

  private async resolveDescription(source: Flow): Promise<string> {
    if (this.flags.description !== undefined) {
      return this.flags.description
    }

    if (this.flags.force) {
      return source.description
    }

    return input({default: source.description, message: 'Description'})
  }
}
