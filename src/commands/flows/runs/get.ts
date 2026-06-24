import {Command, Flags} from '@oclif/core'
import createTable from 'tty-table'

import {getDefaultProfile, getProfile} from '../../../lib/credentials.js'
import {fetchContentFlowRun, type FlowRun} from '../../../lib/flows.js'

function renderRun(run: FlowRun): string {
  const table = createTable(
    [
      {align: 'left', value: 'Run'},
      {align: 'left', value: ''},
    ],
    [
      [
        {align: 'left', value: 'ID'},
        {align: 'left', value: run.id},
      ],
      [
        {align: 'left', value: 'Label'},
        {align: 'left', value: run.label ?? ''},
      ],
      [
        {align: 'left', value: 'Status'},
        {align: 'left', value: run.status ?? ''},
      ],
      [
        {align: 'left', value: 'Created'},
        {align: 'left', value: run.createdDate ?? ''},
      ],
      [
        {align: 'left', value: 'Updated'},
        {align: 'left', value: run.updatedDate ?? ''},
      ],
      [
        {align: 'left', value: 'Tags'},
        {align: 'left', value: (run.tags ?? []).join(', ')},
      ],
    ],
  )

  return table.render()
}

export default class FlowsRunsGet extends Command {
  static description = 'Get a content flow run by id for the hub assigned to the default profile'
  static enableJsonFlag = true
  static examples = [`<%= config.bin %> <%= command.id %> --id Q29udGVudEZsb3dSdW46MzBjOTIxMGY=`]
  static flags = {
    id: Flags.string({char: 'i', description: 'The id of the content flow run to fetch', required: true}),
  }

  async run(): Promise<FlowRun> {
    const {flags} = await this.parse(FlowsRunsGet)

    const profileName = await getDefaultProfile()

    if (profileName === undefined) {
      this.error('No default profile is set. Add one with "workforce profiles add".')
    }

    const profile = await getProfile(profileName)

    if (profile === undefined) {
      this.error(`Profile "${profileName}" does not exist`)
    }

    const run = await fetchContentFlowRun(profile.token, flags.id)

    if (run === undefined) {
      this.error(`No flow run found with id "${flags.id}"`)
    }

    this.log(renderRun(run))

    return run
  }
}
